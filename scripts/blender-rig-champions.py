#!/usr/bin/env python3
"""
blender-rig-champions.py — headless Blender batch rigger for MOBA champion GLBs.

Usage:
  blender --background --python blender-rig-champions.py -- <input.glb> <output.glb>
  blender --background --python blender-rig-champions.py -- --batch <input_dir> <output_dir>

For each champion:
  * imports the GLB, bakes node transforms, normalizes to bottom-center pivot
    (minY = 0, centered X/Z, 1.90 m tall, forward glTF +Z which is Blender -Y)
  * builds a 22-bone humanoid armature fitted to the mesh (legs from foot clusters,
    arms from the lateral silhouette), rolls aligned so local X is the pitch axis
  * tries automatic bone-heat weights; Meshy meshes are non-manifold shells so heat
    fails, and a surface-geodesic capsule skinning fallback is used instead
    (top-4 influences, left/right legs separated, arms gated from the torso)
  * authors 7 skeletal clips (Idle, Walk, Run, CrouchIdle, CrouchWalk, Attack, Cast)
    as NLA tracks and exports GLB with skins, animations and original materials/textures.
"""
import bpy, sys, os, math, heapq
import numpy as np
from mathutils import Vector, Quaternion, Matrix

TARGET_H = 1.90
FPS = 30

BONES_ORDER = ['Hips', 'Spine', 'Spine1', 'Chest', 'Neck', 'Head',
               'LeftShoulder', 'LeftUpperArm', 'LeftLowerArm', 'LeftHand',
               'RightShoulder', 'RightUpperArm', 'RightLowerArm', 'RightHand',
               'LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot', 'LeftToeBase',
               'RightUpperLeg', 'RightLowerLeg', 'RightFoot', 'RightToeBase']
CLIPS = ['Idle', 'Walk', 'Run', 'CrouchIdle', 'CrouchWalk', 'Attack', 'Cast']
LOOPING = {'Idle', 'Walk', 'Run', 'CrouchIdle', 'CrouchWalk'}


def log(*a):
    print('RIG', *a)
    sys.stdout.flush()


# ----------------------------------------------------------------------------
# Import + normalize
# ----------------------------------------------------------------------------

def world_points(meshes):
    pts = []
    for o in meshes:
        mw = o.matrix_world
        pts.extend([tuple(mw @ v.co) for v in o.data.vertices])
    return np.array(pts, dtype=np.float64)


def import_and_normalize(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    if not meshes:
        raise RuntimeError('no mesh in ' + path)
    # bake world transforms (including parents such as moba_normalized_root) into mesh data
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.context.view_layer.update()
    for o in list(bpy.data.objects):
        if o.type != 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)
    for o in meshes:
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    P = world_points(meshes)
    mn = P.min(0)
    mx = P.max(0)
    h = mx[2] - mn[2]
    s = TARGET_H / h if h > 1e-6 else 1.0
    cx = (mn[0] + mx[0]) * 0.5
    cy = (mn[1] + mx[1]) * 0.5
    if abs(s - 1.0) > 1e-4 or abs(cx) > 1e-4 or abs(cy) > 1e-4 or abs(mn[2]) > 1e-4:
        for o in meshes:
            for v in o.data.vertices:
                c = v.co
                c.x = (c.x - cx) * s
                c.y = (c.y - cy) * s
                c.z = (c.z - mn[2]) * s
            o.data.update()
    # facing: the source champions already face Blender -Y == glTF +Z (verified visually);
    # never rotate here so the authored forward direction is preserved.
    return meshes


# ----------------------------------------------------------------------------
# Landmarks
# ----------------------------------------------------------------------------

def band(P, z, half):
    return P[np.abs(P[:, 2] - z) < half]


def x_clusters(xs, gap):
    if len(xs) == 0:
        return []
    xs = np.sort(xs)
    groups = [[xs[0]]]
    for x in xs[1:]:
        if x - groups[-1][-1] > gap:
            groups.append([x])
        else:
            groups[-1].append(x)
    return [np.array(g) for g in groups]


def detect_legs(P, H):
    """Leg lateral centers from foot/ankle slices. +1 = Left (+X), -1 = Right (-X)."""
    cand = {1: [], -1: []}
    for frac in (0.05, 0.08, 0.11, 0.14):
        sel = band(P, frac * H, 0.02 * H)
        for g in x_clusters(sel[:, 0], 0.035):
            if len(g) < 8:
                continue
            m = float(np.median(g))
            if abs(m) > 0.40:
                continue  # outer props / weapons
            if abs(m) < 0.015:
                continue
            central = abs(m) < 0.08
            if central and len(g) <= 30:
                continue
            cand[1 if m > 0 else -1].append((m, len(g), central))
    res = {}
    for s in (1, -1):
        c = cand[s]
        strong = [t for t in c if not t[2]] or c
        if strong:
            w = np.array([t[1] for t in strong], dtype=float)
            res[s] = float(np.sum(w * np.array([t[0] for t in strong])) / w.sum())
        else:
            res[s] = None
    if res[1] is None and res[-1] is None:
        res[1], res[-1] = 0.11, -0.11
    elif res[1] is None:
        res[1] = min(0.20, -res[-1]) if -res[-1] > 0.12 else 0.11
    elif res[-1] is None:
        res[-1] = max(-0.20, -res[1]) if res[1] > 0.12 else -0.11
    for s in (1, -1):
        res[s] = float(np.clip(res[s], -0.36, 0.36))
    if res[1] < 0.02:
        res[1] = 0.06
    if res[-1] > -0.02:
        res[-1] = -0.06
    return res


def leg_center_at(P, H, s, lx, frac, other_lx):
    sel = band(P, frac * H, 0.025 * H)
    if len(sel) == 0:
        return (lx, None)
    xs = sel[:, 0]
    # closer to this leg than to the opposite leg, and within a radius of the leg
    closer = np.abs(xs - lx) <= np.abs(xs - other_lx) + 1e-6
    near = sel[closer & (np.abs(xs - lx) < 0.14)]
    if len(near) < 6:
        return (lx, None)
    return (float(np.median(near[:, 0])), float(np.median(near[:, 1])))


def torso_center_y(P, H):
    sel = P[(P[:, 2] > 0.60 * H) & (P[:, 2] < 0.72 * H) & (np.abs(P[:, 0]) < 0.12)]
    if len(sel) < 5:
        return 0.0
    return float(np.median(sel[:, 1]))


def detect_arms(P, H, legs, cy):
    arms = {}
    for s in (1, -1):
        sh_pts = P[(P[:, 2] > 0.78 * H) & (P[:, 2] < 0.85 * H) & (P[:, 0] * s > 0)]
        ext = float(np.percentile(sh_pts[:, 0] * s, 97)) if len(sh_pts) > 5 else 0.22
        shoulder_x = s * float(np.clip(ext - 0.07, 0.14, 0.30))
        shoulder = np.array([shoulder_x, cy, 0.815 * H])
        torso_half = max(0.13, abs(shoulder_x) - 0.06)
        zs = P[:, 2]
        cand = P[(P[:, 0] * s > torso_half) & (zs > 0.36 * H) & (zs < 0.80 * H)]
        if len(cand) >= 8:
            lat = float(np.percentile(cand[:, 0] * s, 75))
            near = cand[np.abs(cand[:, 0] * s - lat) < 0.10]
            if len(near) < 4:
                near = cand
            ys = near[:, 1]
            # depth: prefer arm points close to the torso depth so held props in front/behind
            # do not drag the arm bone out of the limb
            close = ys[np.abs(ys - cy) < 0.16]
            hy = float(np.median(close)) if len(close) >= 4 else float(np.median(ys))
            hy = float(np.clip(hy, cy - 0.14, cy + 0.14))
            hand = np.array([s * lat, hy, float(np.percentile(near[:, 2], 20))])
        else:
            hand = np.array([shoulder_x + s * 0.16, cy, 0.50 * H])
        hand[2] = float(np.clip(hand[2], 0.42 * H, 0.64 * H))
        if hand[0] * s < abs(shoulder_x) - 0.02:
            hand[0] = s * (abs(shoulder_x) + 0.06)
        arms[s] = (shoulder, hand, torso_half)
    return arms


def build_landmarks(P):
    H = float(P[:, 2].max() - min(0.0, P[:, 2].min()))
    legs = detect_legs(P, H)
    cy = torso_center_y(P, H)
    arms = detect_arms(P, H, legs, cy)
    chains = {}
    for s in (1, -1):
        lx = legs[s]
        knee = leg_center_at(P, H, s, lx, 0.285, legs[-s])
        ankle = leg_center_at(P, H, s, lx, 0.07, legs[-s])
        foot = P[(P[:, 2] < 0.06 * H) & (np.abs(P[:, 0] - ankle[0]) < 0.10)]
        if len(foot) > 3:
            y_front = float(np.percentile(foot[:, 1], 5))
            y_back = float(np.percentile(foot[:, 1], 95))
        else:
            y_front, y_back = ankle[1] if ankle[1] is not None else cy, cy
            y_front -= 0.15
            y_back += 0.06
        chains[s] = {'knee': knee, 'ankle': ankle, 'y_front': y_front, 'y_back': y_back, 'lx': lx}
    hp = P[(P[:, 2] > 0.88 * H) & (np.abs(P[:, 0]) < 0.15)]
    head_y = float(np.median(hp[:, 1])) if len(hp) > 5 else cy
    return {'H': H, 'legs': legs, 'cy': cy, 'arms': arms, 'chains': chains, 'head_y': head_y}


def skeleton_from_landmarks(lm):
    H = lm['H']
    cy = lm['cy']
    B = {}
    B['Hips'] = ((0, cy, 0.52 * H), (0, cy, 0.585 * H), None)
    B['Spine'] = ((0, cy, 0.585 * H), (0, cy, 0.65 * H), 'Hips')
    B['Spine1'] = ((0, cy, 0.65 * H), (0, cy, 0.715 * H), 'Spine')
    B['Chest'] = ((0, cy, 0.715 * H), (0, cy, 0.80 * H), 'Spine1')
    hy = lm['head_y']
    B['Neck'] = ((0, cy, 0.80 * H), (0, (cy + hy) * 0.5, 0.855 * H), 'Chest')
    B['Head'] = ((0, (cy + hy) * 0.5, 0.855 * H), (0, hy, 0.97 * H), 'Neck')
    for s, side in ((1, 'Left'), (-1, 'Right')):
        sh, hand, th = lm['arms'][s]
        sh = np.array(sh, dtype=float)
        hand = np.array(hand, dtype=float)
        clav_root = np.array([s * 0.035, cy, 0.795 * H])
        d = hand - sh
        elbow = sh + d * 0.52
        elbow[1] += 0.015
        dirv = hand - elbow
        hand_end = hand + dirv / max(np.linalg.norm(dirv), 1e-6) * 0.09
        B[side + 'Shoulder'] = (tuple(clav_root), tuple(sh), 'Chest')
        B[side + 'UpperArm'] = (tuple(sh), tuple(elbow), side + 'Shoulder')
        B[side + 'LowerArm'] = (tuple(elbow), tuple(hand), side + 'UpperArm')
        B[side + 'Hand'] = (tuple(hand), tuple(hand_end), side + 'LowerArm')
        c = lm['chains'][s]
        hip = np.array([c['lx'] * 0.85, cy, 0.50 * H])
        ky = c['knee'][1] if c['knee'][1] is not None else cy
        ay = c['ankle'][1] if c['ankle'][1] is not None else cy
        # keep leg depth close to the body depth (props can bias medians)
        ky = float(np.clip(ky, cy - 0.12, cy + 0.12))
        ay = float(np.clip(ay, cy - 0.14, cy + 0.14))
        knee = np.array([c['knee'][0], ky, 0.285 * H])
        ankle = np.array([c['ankle'][0], ay, 0.055 * H])
        yf, yb = c['y_front'], c['y_back']
        ball_y = yf + 0.35 * (yb - yf)
        tip_y = yf + 0.05 * (yb - yf)
        if ball_y > ankle[1] - 0.04:
            ball_y = ankle[1] - 0.08
        if tip_y > ball_y - 0.03:
            tip_y = ball_y - 0.05
        ball = np.array([ankle[0], ball_y, 0.025 * H])
        tip = np.array([ankle[0], tip_y, 0.02 * H])
        B[side + 'UpperLeg'] = (tuple(hip), tuple(knee), 'Hips')
        B[side + 'LowerLeg'] = (tuple(knee), tuple(ankle), side + 'UpperLeg')
        B[side + 'Foot'] = (tuple(ankle), tuple(ball), side + 'LowerLeg')
        B[side + 'ToeBase'] = (tuple(ball), tuple(tip), side + 'Foot')
    return B


def create_armature(B, name='Armature'):
    arm_data = bpy.data.armatures.new(name)
    arm = bpy.data.objects.new(name, arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for bn in BONES_ORDER:
        h, t, p = B[bn]
        eb = arm_data.edit_bones.new(bn)
        eb.head = h
        eb.tail = t
        if (Vector(t) - Vector(h)).length < 1e-3:
            eb.tail = Vector(h) + Vector((0, 0, 0.05))
    for bn in BONES_ORDER:
        p = B[bn][2]
        if p:
            arm_data.edit_bones[bn].parent = arm_data.edit_bones[p]
            arm_data.edit_bones[bn].use_connect = False
    for bn in BONES_ORDER:
        eb = arm_data.edit_bones[bn]
        if 'Arm' in bn or 'Hand' in bn or 'Shoulder' in bn or 'Foot' in bn or 'Toe' in bn:
            eb.align_roll(Vector((0, 0, 1)))
        else:
            # spine / head / legs: local Z faces forward (-Y) so local X is the pitch axis
            eb.align_roll(Vector((0, -1, 0)))
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm


# ----------------------------------------------------------------------------
# Skinning
# ----------------------------------------------------------------------------

def try_auto_weights(meshes, arm):
    for o in meshes:
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        arm.select_set(True)
        bpy.context.view_layer.objects.active = arm
        try:
            bpy.ops.object.parent_set(type='ARMATURE_AUTO')
        except Exception as e:
            log('ARMATURE_AUTO exception:', e)
            return False
    for o in meshes:
        if not any(m.type == 'ARMATURE' for m in o.modifiers):
            return False
        zero = 0
        for v in o.data.vertices:
            if sum(g.weight for g in v.groups) < 1e-4:
                zero += 1
        if zero > 0:
            log('ARMATURE_AUTO left', zero, 'unweighted vertices on', o.name)
            return False
    return True


def clear_skin(meshes):
    for o in meshes:
        for m in list(o.modifiers):
            if m.type == 'ARMATURE':
                o.modifiers.remove(m)
        o.vertex_groups.clear()
        if o.parent is not None:
            mw = o.matrix_world.copy()
            o.parent = None
            o.matrix_world = mw


def seg_distance(P, a, b):
    a = np.asarray(a, dtype=float)
    b = np.asarray(b, dtype=float)
    ab = b - a
    L2 = float(ab @ ab)
    if L2 < 1e-12:
        return np.linalg.norm(P - a, axis=1)
    t = np.clip(((P - a) @ ab) / L2, 0.0, 1.0)
    proj = a + t[:, None] * ab
    return np.linalg.norm(P - proj, axis=1)


class UnionFind:
    def __init__(self, n):
        self.p = list(range(n))

    def find(self, a):
        p = self.p
        while p[a] != a:
            p[a] = p[p[a]]
            a = p[a]
        return a

    def union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.p[ra] = rb


def build_graph(meshes, bridge=0.035):
    """Vertex graph from mesh edges (welded by position) + short bridges between nearby shells."""
    P = world_points(meshes)
    n = len(P)
    uf = UnionFind(n)
    key_to_rep = {}
    weld = np.arange(n)
    for i in range(n):
        k = (round(P[i, 0], 5), round(P[i, 1], 5), round(P[i, 2], 5))
        if k in key_to_rep:
            weld[i] = key_to_rep[k]
        else:
            key_to_rep[k] = i
    adj = [dict() for _ in range(n)]

    def add_edge(i, j, w=None):
        i = int(weld[i]); j = int(weld[j])
        if i == j:
            return
        d = float(np.linalg.norm(P[i] - P[j])) if w is None else w
        prev = adj[i].get(j)
        if prev is None or d < prev:
            adj[i][j] = d
            adj[j][i] = d
        uf.union(i, j)

    off = 0
    for o in meshes:
        for e in o.data.edges:
            add_edge(off + e.vertices[0], off + e.vertices[1])
        off += len(o.data.vertices)

    # bridge disconnected shells (armor plates, weapons, cloth pieces) to the nearest other shell
    comps = {}
    for i in range(n):
        if weld[i] != i:
            continue
        comps.setdefault(uf.find(i), []).append(i)
    if len(comps) > 1:
        cell = bridge
        grid = {}
        reps = [i for i in range(n) if weld[i] == i]
        for i in reps:
            c = tuple(np.floor(P[i] / cell).astype(int))
            grid.setdefault(c, []).append(i)
        # union-find over components for connectivity
        comp_ids = list(comps.keys())
        for cid, members in comps.items():
            # candidate links: nearest vertex in a different component within bridge distance
            best = None
            for i in members:
                c = np.floor(P[i] / cell).astype(int)
                for dx in (-1, 0, 1):
                    for dy in (-1, 0, 1):
                        for dz in (-1, 0, 1):
                            for j in grid.get((c[0] + dx, c[1] + dy, c[2] + dz), ()):
                                if uf.find(j) == uf.find(i):
                                    continue
                                d = float(np.linalg.norm(P[i] - P[j]))
                                if d <= bridge and (best is None or d < best[0]):
                                    best = (d, i, j)
            if best is not None:
                add_edge(best[1], best[2], best[0] + 0.01)
        # second pass with larger radius for still-isolated shells
        comps2 = {}
        for i in reps:
            comps2.setdefault(uf.find(i), []).append(i)
        if len(comps2) > 1:
            main = max(comps2.values(), key=len)
            main_set = set(main)
            main_pts = P[main]
            for cid, members in comps2.items():
                if members is main or set(members) <= main_set:
                    continue
                best = None
                mp = P[members]
                # nearest main vertex
                for idx_i, i in enumerate(members):
                    d = np.linalg.norm(main_pts - mp[idx_i], axis=1)
                    j = int(np.argmin(d))
                    if best is None or d[j] < best[0]:
                        best = (float(d[j]), i, main[j])
                if best is not None:
                    add_edge(best[1], best[2], best[0] * 1.5 + 0.02)
    return P, adj, weld


def dijkstra(adj, seeds):
    n = len(adj)
    dist = np.full(n, np.inf)
    pq = []
    for i, d0 in seeds:
        if d0 < dist[i]:
            dist[i] = d0
            heapq.heappush(pq, (d0, i))
    while pq:
        d, i = heapq.heappop(pq)
        if d > dist[i]:
            continue
        for j, w in adj[i].items():
            nd = d + w
            if nd < dist[j]:
                dist[j] = nd
                heapq.heappush(pq, (nd, j))
    return dist


def fallback_skin(meshes, arm, B, lm):
    P, adj, weld = build_graph(meshes)
    n = len(P)
    H = lm['H']
    cy = lm['cy']
    names = BONES_ORDER
    bidx = {b: i for i, b in enumerate(names)}
    D = np.zeros((len(names), n))
    for bi, bn in enumerate(names):
        h, t, _ = B[bn]
        D[bi] = seg_distance(P, h, t)

    # region gates ---------------------------------------------------------
    x = P[:, 0]
    z = P[:, 2]
    legs_x = lm['legs']
    allowed = np.ones((len(names), n), dtype=bool)

    arm_bones_L = ['LeftShoulder', 'LeftUpperArm', 'LeftLowerArm', 'LeftHand']
    arm_bones_R = ['RightShoulder', 'RightUpperArm', 'RightLowerArm', 'RightHand']
    leg_bones_L = ['LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot', 'LeftToeBase']
    leg_bones_R = ['RightUpperLeg', 'RightLowerLeg', 'RightFoot', 'RightToeBase']
    torso = ['Hips', 'Spine', 'Spine1', 'Chest']

    shoulder_z = 0.80 * H
    hip_z = 0.50 * H
    for s, armb, legb, otherleg in ((1, arm_bones_L, leg_bones_L, leg_bones_R), (-1, arm_bones_R, leg_bones_R, leg_bones_L)):
        side = x * s
        torso_half = lm['arms'][s][2]
        d_arm = np.min(D[[bidx[b] for b in armb]], axis=0)
        d_tor = np.min(D[[bidx[b] for b in torso + ['Neck']]], axis=0)
        d_leg = np.min(D[[bidx[b] for b in legb + otherleg]], axis=0)
        # arm region: lateral of the torso, above mid-thigh, closer to the arm chain than to the legs
        in_arm = (side > torso_half * 0.92) & (z > 0.30 * H) & (z < shoulder_z + 0.16 * H) & (d_arm < d_leg * 1.15 + 0.02)
        # held weapons hanging beside the legs: lateral of the leg outer edge
        leg_outer = abs(legs_x[s]) + 0.11
        weapon = (side > leg_outer) & (z <= 0.30 * H) & (z > 0.0) & (d_arm < d_leg + 0.25)
        arm_region = in_arm | weapon
        # torso core never takes arm weights (no bat-wing)
        core = (np.abs(x) < torso_half * 0.80) & (z > hip_z - 0.05 * H)
        arm_region &= ~core
        for b in armb:
            allowed[bidx[b]] &= arm_region | ((z > shoulder_z - 0.02 * H) & (side > torso_half * 0.55) & (d_arm < d_tor + 0.05) & ~core)
        # legs: below the waist, correct side
        midline = 0.5 * (legs_x[1] + legs_x[-1])
        leg_region = (z < hip_z + 0.06 * H) & (((x - midline) * s) >= -0.005) & ~weapon
        for b in legb:
            allowed[bidx[b]] &= leg_region
        # arms never influence legs
        for b in armb:
            allowed[bidx[b]] &= ~(leg_region & (z < 0.30 * H) & ~weapon)

    # head / neck only near the top
    allowed[bidx['Head']] &= z > 0.78 * H
    allowed[bidx['Neck']] &= z > 0.72 * H
    for b in torso:
        allowed[bidx[b]] &= z > 0.36 * H
    allowed[bidx['Hips']] &= z > 0.30 * H

    # geodesic distances from seeds near each bone ---------------------------
    G = np.full((len(names), n), np.inf)
    for bi, bn in enumerate(names):
        radius = 0.075 if ('Hand' in bn or 'Foot' in bn or 'Toe' in bn or 'Shoulder' in bn) else 0.10
        seeds_mask = (D[bi] < radius) & allowed[bi]
        if seeds_mask.sum() < 3:
            order = np.argsort(np.where(allowed[bi], D[bi], np.inf))
            order = [i for i in order[:6] if np.isfinite(D[bi][i]) and allowed[bi][i]]
            seeds = [(int(weld[i]), float(D[bi][i])) for i in order]
        else:
            seeds = [(int(weld[i]), float(D[bi][i])) for i in np.nonzero(seeds_mask)[0]]
        if not seeds:
            continue
        dist = dijkstra(adj, seeds)
        G[bi] = dist[weld]

    sigma = 0.085
    W = np.zeros((len(names), n))
    for bi in range(len(names)):
        g = G[bi]
        euc = D[bi]
        # blend geodesic with euclidean so locally smooth, surface-aware elsewhere
        d = np.where(np.isfinite(g), 0.75 * g + 0.25 * euc, euc + 0.35)
        w = 1.0 / (d * d + 0.0015) ** 1.5
        w[~allowed[bi]] = 0.0
        W[bi] = w
    # vertices with nothing allowed: fall back to nearest torso/hips bone
    tot = W.sum(axis=0)
    orphan = tot <= 0
    if orphan.any():
        for i in np.nonzero(orphan)[0]:
            bi = bidx['Hips'] if z[i] < 0.6 * H else bidx['Chest']
            W[bi, i] = 1.0
    # top-4
    for i in range(n):
        col = W[:, i]
        if len(col) > 4:
            keep = np.argpartition(col, -4)[-4:]
            mask = np.zeros(len(col), dtype=bool)
            mask[keep] = True
            col[~mask] = 0.0
        # drop tiny influences
        col[col < col.max() * 0.02] = 0.0
        ssum = col.sum()
        W[:, i] = col / ssum if ssum > 0 else col

    # write vertex groups
    clear_skin(meshes)
    off = 0
    unweighted = 0
    for o in meshes:
        groups = {bn: o.vertex_groups.new(name=bn) for bn in names}
        for vi in range(len(o.data.vertices)):
            gi = off + vi
            wrote = False
            for bi, bn in enumerate(names):
                w = float(W[bi, gi])
                if w > 1e-4:
                    groups[bn].add([vi], w, 'REPLACE')
                    wrote = True
            if not wrote:
                unweighted += 1
        off += len(o.data.vertices)
        mod = o.modifiers.new('Armature', 'ARMATURE')
        mod.object = arm
        o.parent = arm
        o.matrix_parent_inverse = arm.matrix_world.inverted()
    return unweighted


# ----------------------------------------------------------------------------
# Animation
# ----------------------------------------------------------------------------

def rot_world(pb, axis, angle):
    """Rotate a pose bone by 'angle' around a world/armature axis, on top of its current local rotation."""
    if abs(angle) < 1e-9:
        return
    pb.rotation_mode = 'QUATERNION'
    if pb.parent:
        parent_delta = pb.parent.matrix @ pb.parent.bone.matrix_local.inverted()
        orient = parent_delta @ pb.bone.matrix_local
    else:
        orient = pb.bone.matrix_local.copy()
    local_axis = orient.to_3x3().inverted() @ Vector(axis)
    if local_axis.length < 1e-8:
        return
    local_axis.normalize()
    pb.rotation_quaternion = pb.rotation_quaternion @ Quaternion(local_axis, angle)


X = (1, 0, 0)
Y = (0, 1, 0)
Z = (0, 0, 1)


def reset_pose(arm):
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = Quaternion()
        pb.location = (0, 0, 0)
        pb.scale = (1, 1, 1)
    bpy.context.view_layer.update()


def move_hips_world(arm, dx, dy, dz):
    pb = arm.pose.bones['Hips']
    basis = pb.bone.matrix_local.to_3x3()
    local = basis.inverted() @ Vector((dx, dy, dz))
    pb.location = local
    bpy.context.view_layer.update()


def apply_pose(arm, pose):
    """pose: dict bone -> list of (axis, angle) plus optional 'hips_move'."""
    reset_pose(arm)
    hm = pose.get('hips_move')
    if hm:
        move_hips_world(arm, *hm)
    for bn in BONES_ORDER:
        for axis, ang in pose.get(bn, ()):
            rot_world(arm.pose.bones[bn], axis, ang)
        bpy.context.view_layer.update()


def key_all(arm, frame):
    for pb in arm.pose.bones:
        pb.keyframe_insert('rotation_quaternion', frame=frame, group=pb.name)
        pb.keyframe_insert('location', frame=frame, group=pb.name)


def smooth_action(act):
    for fc in action_fcurves(act):
        for kp in fc.keyframe_points:
            kp.interpolation = 'BEZIER'
            kp.easing = 'AUTO'
            kp.handle_left_type = 'AUTO_CLAMPED'
            kp.handle_right_type = 'AUTO_CLAMPED'
        fc.update()


def action_fcurves(act):
    fcs = []
    if hasattr(act, 'fcurves') and len(getattr(act, 'fcurves', [])):
        return list(act.fcurves)
    # Blender 4.4+ layered actions
    for layer in getattr(act, 'layers', []):
        for strip in layer.strips:
            for cb in getattr(strip, 'channelbags', []):
                fcs.extend(cb.fcurves)
    if not fcs and hasattr(act, 'fcurves'):
        return list(act.fcurves)
    return fcs


def deg(a):
    return math.radians(a)


def locomotion_pose(t, run=False, crouch=False):
    """t in [0,1). Bold, unmistakable top-down MOBA locomotion. Left leg forward at t=0.25."""
    ph = 2 * math.pi * t
    s = math.sin(ph)
    c = math.cos(ph)
    pose = {}
    if run:
        thigh, knee, arm_sw, bob, lean, elbow = 38, 62, 38, 0.075, 15, 68
    elif crouch:
        thigh, knee, arm_sw, bob, lean, elbow = 28, 38, 26, 0.045, 18, 60
    else:
        thigh, knee, arm_sw, bob, lean, elbow = 30, 48, 30, 0.055, 7, 20
    base_thigh = 0
    base_knee = 0
    hip_drop = 0.0
    if crouch:
        base_thigh = 34
        base_knee = 54
        hip_drop = -0.22
    for side, sg in (('Left', 1.0), ('Right', -1.0)):
        # forward swing is negative rotation about world X for downward limbs
        sw = s * sg  # +1 => this leg forward (contact), -1 => leg back (push-off)
        pose[side + 'UpperLeg'] = [(X, deg(-(base_thigh + thigh * sw)))]
        # knee bends most during swing-through (after push-off, passing under hips)
        # FIX (backwards stride): the old term sin(ph - pi/2) * sg peaked while the leg
        # swept from front to back (stance), so the knee bent on the backward sweep and
        # AnimatorSystem's detector (corr(knee flexion, forward foot velocity) < -0.1)
        # flagged every clip as reversed. The left leg (sg=+1) travels backward during
        # ph in (pi/2, 3pi/2) and swings FORWARD during ph in (3pi/2, 5pi/2), whose
        # middle ph = 0 / 2pi is where cos(ph) = +1. So the forward-swing phase is
        # +cos(ph) * sg (right leg mirrored by sg = -1).
        swing_phase = math.cos(ph) * sg  # positive while this foot swings forward
        bend = base_knee + knee * (max(0.0, swing_phase) ** 1.1)
        if not crouch:
            bend += (10 if not run else 16) * max(0.0, -sw)
        pose[side + 'LowerLeg'] = [(X, deg(bend))]
        # keep foot roughly level at contact, toe-up during swing
        ankle = bend * 0.48 - (thigh * sw) * 0.35
        if crouch:
            ankle = bend * 0.55 - base_thigh * 0.55
        pose[side + 'Foot'] = [(X, deg(-ankle))]
        # symmetric counter-swing arms: forward when opposite leg is forward, back when same leg is forward
        arm = -arm_sw * sw
        pose[side + 'UpperArm'] = [(X, deg(-arm))]
        # bend elbow more on forward swing, relax on back-swing for clear silhouette
        fwd_factor = max(0.0, -sw)
        back_factor = max(0.0, sw)
        elb = elbow * (0.45 + 0.70 * fwd_factor) if not run else elbow * (0.70 + 0.40 * fwd_factor)
        if crouch:
            elb = elbow + 10 * fwd_factor
        pose[side + 'LowerArm'] = [(X, deg(-max(8.0, elb - 6.0 * back_factor)))]
    # FIXED hip bob: LOWEST at wide-stride contact (ph=pi/2, 3pi/2 => cos(2ph)=-1),
    # HIGHEST at passing (ph=0, pi => cos(2ph)=+1). Keeps stance foot planted!
    bob_z = -bob * 0.5 * (1.0 - math.cos(2 * ph))
    sway = 0.028 * s if not run else 0.020 * s
    hip_tw = (10 if not run else 14) * s
    pose['hips_move'] = (sway, 0.0, hip_drop + bob_z)
    pose['Hips'] = [(Z, deg(hip_tw)), (X, deg(lean * 0.25))]
    pose['Spine'] = [(X, deg(lean * 0.35)), (Z, deg(-hip_tw * 0.45))]
    pose['Spine1'] = [(X, deg(lean * 0.25)), (Z, deg(-hip_tw * 0.30))]
    pose['Chest'] = [(X, deg(lean * 0.25)), (Z, deg(-hip_tw * 0.55))]
    pose['Head'] = [(X, deg(-lean * 0.55)), (Z, deg(hip_tw * 0.25))]
    if crouch:
        for side in ('Left', 'Right'):
            pose[side + 'UpperArm'] = pose[side + 'UpperArm'] + [(X, deg(-16))]
    return pose


def idle_pose(t, crouch=False):
    ph = 2 * math.pi * t
    b = math.sin(ph)          # breathing
    w = math.sin(ph)          # weight shift (same period keeps loop seamless)
    pose = {}
    lean = 14 if crouch else 0
    pose['Spine'] = [(X, deg(lean * 0.4 + 1.2 * b))]
    pose['Spine1'] = [(X, deg(lean * 0.3 - 1.0 * b))]
    pose['Chest'] = [(X, deg(lean * 0.3 - 1.6 * b))]
    pose['Neck'] = [(X, deg(0.8 * b))]
    pose['Head'] = [(X, deg(-lean * 0.6 + 1.0 * math.sin(ph + 0.6))), (Z, deg(2.0 * math.sin(ph)))]
    pose['Hips'] = [(Z, deg(1.5 * w)), (Y, deg(1.2 * w))]
    shift = 0.012 * w
    if crouch:
        pose['hips_move'] = (shift, 0.0, -0.27 + 0.006 * b)
        for side, sg in (('Left', 1), ('Right', -1)):
            pose[side + 'UpperLeg'] = [(X, deg(-40))]
            pose[side + 'LowerLeg'] = [(X, deg(66))]
            pose[side + 'Foot'] = [(X, deg(-26))]
            pose[side + 'UpperArm'] = [(X, deg(-22 + 1.5 * b)), (Y, deg(sg * -6))]
            pose[side + 'LowerArm'] = [(X, deg(-58))]
    else:
        pose['hips_move'] = (shift, 0.0, -0.004 * (1 - math.cos(ph)) * 0.5)
        for side, sg in (('Left', 1), ('Right', -1)):
            pose[side + 'UpperArm'] = [(X, deg(1.5 * b)), (Y, deg(sg * 1.5 * b))]
            pose[side + 'LowerArm'] = [(X, deg(-6 - 1.5 * b))]
    return pose


def attack_pose(u):
    """u in [0,1]: wind-up, fast swing, follow-through, recoil to ready."""
    def seg(a, b, x):
        if x <= a:
            return 0.0
        if x >= b:
            return 1.0
        k = (x - a) / (b - a)
        return k * k * (3 - 2 * k)
    wind = seg(0.0, 0.28, u)
    swing = seg(0.28, 0.52, u)
    back = seg(0.62, 1.0, u)
    # right arm: back/up on wind-up, forward and across on swing
    arm_pitch = 55 * wind - 130 * swing
    arm_pitch = arm_pitch * (1 - back)
    twist = 18 * wind - 40 * swing
    twist *= (1 - back)
    pose = {}
    pose['RightUpperArm'] = [(X, deg(-arm_pitch)), (Z, deg(twist * 0.6))]
    pose['RightLowerArm'] = [(X, deg(-(20 * wind + 10 * swing) * (1 - back)))]
    pose['LeftUpperArm'] = [(X, deg(-(-15 * wind + 30 * swing) * (1 - back)))]
    pose['LeftLowerArm'] = [(X, deg(-10 * (1 - back)))]
    pose['Chest'] = [(Z, deg(twist)), (X, deg((4 * swing) * (1 - back)))]
    pose['Spine1'] = [(Z, deg(twist * 0.4))]
    pose['Spine'] = [(X, deg(6 * swing * (1 - back)))]
    pose['Hips'] = [(Z, deg(twist * 0.35))]
    pose['Head'] = [(Z, deg(-twist * 0.4))]
    step = math.sin(math.pi * min(1.0, u / 0.9)) if u < 0.9 else 0.0
    pose['RightUpperLeg'] = [(X, deg(-8 * step))]
    pose['LeftUpperLeg'] = [(X, deg(6 * step))]
    pose['hips_move'] = (0.0, -0.04 * swing * (1 - back), -0.02 * step)
    return pose


def cast_pose(u):
    def seg(a, b, x):
        if x <= a:
            return 0.0
        if x >= b:
            return 1.0
        k = (x - a) / (b - a)
        return k * k * (3 - 2 * k)
    gather = seg(0.0, 0.35, u)
    thrust = seg(0.35, 0.58, u)
    settle = seg(0.72, 1.0, u)
    pose = {}
    # gather: arms draw back/up and elbows bend; thrust: both arms forward
    pitch = -25 * gather + 95 * thrust
    pitch *= (1 - settle)
    bend = 45 * gather - 35 * thrust
    bend *= (1 - settle)
    for side, sg in (('Left', 1), ('Right', -1)):
        pose[side + 'UpperArm'] = [(X, deg(-pitch)), (Y, deg(sg * (-10 * gather + 4 * thrust) * (1 - settle)))]
        pose[side + 'LowerArm'] = [(X, deg(-max(0.0, bend) - 8 * thrust * (1 - settle)))]
    lean_back = 6 * gather * (1 - thrust)
    lean_fwd = 10 * thrust
    lx = (-lean_back + lean_fwd) * (1 - settle)
    pose['Spine'] = [(X, deg(lx * 0.4))]
    pose['Spine1'] = [(X, deg(lx * 0.3))]
    pose['Chest'] = [(X, deg(lx * 0.3))]
    pose['Head'] = [(X, deg(-lx * 0.3))]
    crouch = 0.03 * gather * (1 - settle) + 0.02 * thrust * (1 - settle)
    for side in ('Left', 'Right'):
        pose[side + 'UpperLeg'] = [(X, deg(-10 * (crouch / 0.05)))]
        pose[side + 'LowerLeg'] = [(X, deg(16 * (crouch / 0.05)))]
        pose[side + 'Foot'] = [(X, deg(-6 * (crouch / 0.05)))]
    pose['hips_move'] = (0.0, -0.03 * thrust * (1 - settle), -crouch)
    return pose


def character_meshes(meshes):
    """Only the real skinned character meshes. Blender's glTF importer creates a bone
    custom-shape Icosphere (z -1..1, collection glTF_not_exported) when importing a
    rigged GLB; counting it made evaluated_min_z() return about -1.0, and the old
    abs(mz) < 0.35 guard then skipped grounding on every key (feet sank to -0.5 m)."""
    out = []
    for o in meshes:
        if o.type != 'MESH':
            continue
        if any(c.name == 'glTF_not_exported' for c in o.users_collection):
            continue
        if not any(m.type == 'ARMATURE' for m in o.modifiers):
            continue
        out.append(o)
    return out or [o for o in meshes if o.type == 'MESH']


def evaluated_min_z(meshes):
    dg = bpy.context.evaluated_depsgraph_get()
    mz = 1e9
    for o in character_meshes(meshes):
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        mw = ev.matrix_world
        for v in me.vertices:
            z = (mw @ v.co).z
            if z < mz:
                mz = z
        ev.to_mesh_clear()
    return mz


GROUND_EPS = 0.012  # target clearance of the lowest skinned vertex above z = 0


def build_clip(arm, meshes, name, duration, pose_fn, samples, ground=True):
    if arm.animation_data is None:
        arm.animation_data_create()
    # Mute any existing NLA tracks so they never bleed into pose evaluation
    for tr in arm.animation_data.nla_tracks:
        tr.mute = True
    arm.animation_data.action = None
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    frames = int(round(duration * FPS))
    # Key EVERY frame: the exporter samples every frame anyway, and per-frame keys make
    # the exported result identical to the grounded poses evaluated here.
    keys = []
    for f in range(frames + 1):
        t = f / frames if frames else 0.0
        if name in LOOPING and f == frames:
            t = 0.0  # seamless loop: last key equals first
        keys.append((f, t))
    recorded = []
    for frame, t in keys:
        pose = pose_fn(t)
        apply_pose(arm, pose)
        if ground:
            mz = evaluated_min_z(meshes)
            hm = pose.get('hips_move', (0.0, 0.0, 0.0))
            pose = dict(pose)
            # shift hips vertically so the lowest skinned point sits at z = GROUND_EPS
            pose['hips_move'] = (hm[0], hm[1], hm[2] - mz + GROUND_EPS)
            apply_pose(arm, pose)
            for _ in range(3):
                mz2 = evaluated_min_z(meshes)
                if abs(mz2 - GROUND_EPS) < 0.0005:
                    break
                hm = pose['hips_move']
                pose['hips_move'] = (hm[0], hm[1], hm[2] - mz2 + GROUND_EPS)
                apply_pose(arm, pose)
        recorded.append((frame, pose))
    arm.animation_data.action = act
    for frame, pose in recorded:
        bpy.context.scene.frame_set(frame)
        apply_pose(arm, pose)
        key_all(arm, frame)
    for fc in action_fcurves(act):
        for kp in fc.keyframe_points:
            kp.interpolation = 'LINEAR'
        fc.update()
    arm.animation_data.action = None
    for tr in arm.animation_data.nla_tracks:
        tr.mute = False
    track = arm.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 0, act)
    strip.name = name
    return act, frames


def author_animations(arm, meshes):
    bpy.context.scene.render.fps = FPS
    specs = [
        ('Idle', 2.0, lambda t: idle_pose(t, False), 16),
        ('Walk', 0.80, lambda t: locomotion_pose(t, run=False, crouch=False), 16),
        ('Run', 0.54, lambda t: locomotion_pose(t, run=True, crouch=False), 16),
        ('CrouchIdle', 2.0, lambda t: idle_pose(t, True), 16),
        ('CrouchWalk', 0.80, lambda t: locomotion_pose(t, run=False, crouch=True), 16),
        ('Attack', 0.55, attack_pose, 16),
        ('Cast', 0.65, cast_pose, 16),
    ]
    end = 1
    for name, dur, fn, samples in specs:
        _, frames = build_clip(arm, meshes, name, dur, fn, samples, ground=True)
        end = max(end, frames)
    reset_pose(arm)
    bpy.context.scene.frame_start = 0
    bpy.context.scene.frame_end = end


# ----------------------------------------------------------------------------
# Export
# ----------------------------------------------------------------------------

def export_glb(path):
    for img in bpy.data.images:
        if img.source == 'FILE' and not img.packed_file:
            try:
                img.pack()
            except Exception:
                pass
    kwargs = dict(
        filepath=path,
        export_format='GLB',
        export_yup=True,
        export_skins=True,
        export_animations=True,
        export_animation_mode='NLA_TRACKS',
        export_materials='EXPORT',
        export_texcoords=True,
        export_normals=True,
        export_optimize_animation_size=True,
        export_image_format='AUTO',
        export_def_bones=False,
        export_leaf_bone=False,
        export_influence_nb=4,
        export_force_sampling=True,
        export_frame_range=False,
        export_anim_slide_to_zero=True,
        export_rest_position_armature=True,
        export_apply=False,
    )
    props = bpy.ops.export_scene.gltf.get_rna_type().properties
    kwargs = {k: v for k, v in kwargs.items() if k == 'filepath' or k in props}
    bpy.ops.export_scene.gltf(**kwargs)


def reanimate_existing(inp, out):
    """Re-author the 7 locomotion/combat clips on an already-rigged 22-bone champion GLB."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=inp)
    arms = [o for o in bpy.data.objects if o.type == 'ARMATURE']
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    if not arms or not meshes:
        return process(inp, out)
    arm = arms[0]
    if not all(bn in arm.pose.bones for bn in BONES_ORDER):
        return process(inp, out)
    if arm.animation_data:
        arm.animation_data.action = None
        while len(arm.animation_data.nla_tracks) > 0:
            arm.animation_data.nla_tracks.remove(arm.animation_data.nla_tracks[0])
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    reset_pose(arm)
    author_animations(arm, meshes)
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    export_glb(out)
    log('REANIMATED', out)
    return 'reanimated'


def process(inp, out):
    meshes = import_and_normalize(inp)
    P = world_points(meshes)
    lm = build_landmarks(P)
    B = skeleton_from_landmarks(lm)
    arm = create_armature(B)
    method = 'auto'
    if not try_auto_weights(meshes, arm):
        clear_skin(meshes)
        unweighted = fallback_skin(meshes, arm, B, lm)
        method = 'geodesic-capsule-fallback'
        log(os.path.basename(inp), 'fallback unweighted', unweighted)
    log(os.path.basename(inp), 'skinning', method, 'legs', {k: round(v, 3) for k, v in lm['legs'].items()})
    author_animations(arm, meshes)
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    export_glb(out)
    log('WROTE', out, method)
    return method


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    reanim = False
    if '--reanimate' in argv:
        reanim = True
        argv = [a for a in argv if a != '--reanimate']
    fn = reanimate_existing if reanim else process
    if len(argv) >= 3 and argv[0] == '--batch':
        indir, outdir = argv[1], argv[2]
        only = set(argv[3:])
        for f in sorted(os.listdir(indir)):
            if f.endswith('.glb') and (not only or f in only or f[:-4] in only):
                fn(os.path.join(indir, f), os.path.join(outdir, f))
    elif len(argv) >= 2:
        fn(argv[0], argv[1])
    else:
        print('usage: blender --background --python blender-rig-champions.py -- [--reanimate] <input.glb> <output.glb>')
        print('       blender --background --python blender-rig-champions.py -- [--reanimate] --batch <input_dir> <output_dir> [names...]')
        sys.exit(2)


if __name__ == '__main__':
    main()
