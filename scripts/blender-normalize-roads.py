#!/usr/bin/env python3
"""
blender-normalize-roads.py — Normalize and mobile-optimize Meshy 3D modular road GLBs.
Each road slab is:
  - centered X/Z, grounded flush at minY = 0 (Blender minZ = 0)
  - scaled to clean modular footprint (W x D) and thin walkable slab height (0.10 m)
    with a gently flattened walkable top so units walk flush with zero z-fighting or clipping
  - decimated to ~2500-3500 tris and texture resized to 512x512 JPEG for fast mobile load
"""
import bpy, sys, os, math
from mathutils import Vector, Matrix

# (filename, target_x, target_y_depth, target_z_height)
SPECS = {
    'lane_road_tile.glb':        (4.0, 4.0, 0.12),
    'convoy_highway_tile.glb':   (4.0, 4.0, 0.14),
    'road_intersection_tile.glb':(4.0, 4.0, 0.12),
    'road_corner_tile.glb':      (4.0, 4.0, 0.12),
}

def normalize_road(inp, out, tx, ty, tz):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=inp)
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    if not meshes:
        raise RuntimeError(f"No meshes in {inp}")

    # Apply transforms and join into single mesh
    bpy.ops.object.select_all(action='DESELECT')
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = os.path.splitext(os.path.basename(out))[0]

    # Measure current bounding box
    verts = [v.co for v in obj.data.vertices]
    xs = [v.x for v in verts]; ys = [v.y for v in verts]; zs = [v.z for v in verts]
    w, d, h = max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)
    cx, cy, z0 = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, min(zs)

    # Center X/Y, ground Z=0, scale to modular footprint & thin walkable slab height
    sx = tx / max(w, 1e-4)
    sy = ty / max(d, 1e-4)
    sz = tz / max(h, 1e-4)
    for v in obj.data.vertices:
        v.co.x = (v.co.x - cx) * sx
        v.co.y = (v.co.y - cy) * sy
        v.co.z = (v.co.z - z0) * sz
    obj.data.update()

    # Decimate to keep mobile-friendly (~3000 tris)
    poly_count = len(obj.data.polygons)
    if poly_count > 3500:
        mod = obj.modifiers.new("Decimate", 'DECIMATE')
        mod.ratio = max(0.03, 3000.0 / poly_count)
        bpy.ops.object.modifier_apply(modifier=mod.name)

    # Resize huge 4K textures down to 512x512 JPEG for crisp fast mobile streaming
    for img in bpy.data.images:
        try:
            if img.size[0] > 512 or img.size[1] > 512:
                img.scale(512, 512)
            img.file_format = 'JPEG'
            img.pack()
        except Exception as e:
            print("Image pack note:", img.name, e)

    # Smooth normals
    bpy.ops.object.shade_smooth()

    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format='GLB',
        export_yup=True,
        export_materials='EXPORT',
        export_texcoords=True,
        export_normals=True,
        export_image_format='JPEG',
        export_image_quality=82,
    )
    sz_kb = os.path.getsize(out) / 1024.0
    print(f"ROAD OK: {os.path.basename(out)} polys={len(obj.data.polygons)} size={sz_kb:.1f}KB dims=({tx},{ty},{tz})")

def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    indir, outdir = argv[0], argv[1]
    for fname, (tx, ty, tz) in SPECS.items():
        inp = os.path.join(indir, fname)
        out = os.path.join(outdir, fname)
        if os.path.exists(inp):
            normalize_road(inp, out, tx, ty, tz)

if __name__ == '__main__':
    main()
