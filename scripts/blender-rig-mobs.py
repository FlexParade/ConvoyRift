#!/usr/bin/env python3
"""
blender-rig-mobs.py - headless Blender rigger for the 5 static MOBA mob GLBs.

Usage:
  blender --background --python blender-rig-mobs.py -- <input.glb> <output.glb>
  blender --background --python blender-rig-mobs.py -- --batch <input_dir> <output_dir> [names...]

Mobs:
  lane_minion, lane_elite, forest_golem, forest_shaman : biped -> 22-bone humanoid
      (same bone names as the champions: Hips, Spine, Spine1, Chest, Neck, Head,
       Left/Right Shoulder/UpperArm/LowerArm/Hand, Left/Right UpperLeg/LowerLeg/Foot/ToeBase)
  forest_stalker : quadruped wolf -> 21-bone quadruped
      Hips (pelvis), Spine, Chest, Neck, Head, Tail1, Tail2,
      Left/Right FrontUpperLeg, FrontLowerLeg, FrontFoot   (front legs)
      Left/Right UpperLeg, LowerLeg, Foot, ToeBase          (hind legs; champion leg names)

Preserves each mob's authored height, bottom-center pivot (min z = 0), facing and
embedded textures. Clips: Idle, Walk, Run, Attack (+ Cast for forest_shaman).
Walk/Run are native forward (knee flexes while the foot swings forward) and every
frame of every clip is grounded so the lowest skinned vertex sits at z = GROUND_EPS.
"""
import bpy, sys, os, math
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import importlib.util
_spec = importlib.util.spec_from_file_location('champ_rig', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'blender-rig-champions.py'))
C = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(C)

FPS = 30
GROUND_EPS = 0.012
X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)


def log(*a):
    print('MOBRIG', *a)
    sys.stdout.flush()


def deg(a):
    return math.radians(a)


# ---------------------------------------------------------------------------
# Import, keeping authored size / pivot / facing
# ---------------------------------------------------------------------------

def import_keep(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    meshes = [o for o in bpy.data.objects if o.type == 'MESH'
              and not any(c.name == 'glTF_not_exported' for c in o.users_collection)]
    if not meshes:
        raise RuntimeError('no mesh in ' + path)
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.context.view_layer.update()
    for o in list(bpy.data.objects):
        if o not in meshes:
            bpy.data.objects.remove(o, do_unlink=True)
    for o in meshes:
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    P = C.world_points(meshes)
    mn = P.min(0)
    mx = P.max(0)
    cx = (mn[0] + mx[0]) * 0.5
    cy = (mn[1] + mx[1]) * 0.5
    # bottom-center pivot only (no rescale): authored mob heights are preserved
    if abs(cx) > 1e-4 or abs(cy) > 1e-4 or abs(mn[2]) > 1e-4:
        for o in meshes:
            for v in o.data.vertices:
                v.co.x -= cx
                v.co.y -= cy
                v.co.z -= mn[2]
            o.data.update()
    return meshes


# ---------------------------------------------------------------------------
# Generic pose helpers (work for any bone list)
# ---------------------------------------------------------------------------

def reset_pose(arm):
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
        pb.scale = (1, 1, 1)
    bpy.context.view_layer.update()


def move_hips_world(arm, dx, dy, dz):
    pb = arm.pose.bones['Hips']
    basis = pb.bone.matrix_local.to_3x3()
    pb.location = basis.inverted() @ Vector((dx, dy, dz))
    bpy.context.view_layer.update()


def apply_pose(arm, pose, order):
    reset_pose(arm)
    hm = pose.get('hips_move')
    if hm:
        move_hips_world(arm, *hm)
    for bn in order:
        for axis, ang in pose.get(bn, ()):
            C.rot_world(arm.pose.bones[bn], axis, ang)
        bpy.context.view_layer.update()


def key_all(arm, frame):
    for pb in arm.pose.bones:
        pb.keyframe_insert('rotation_quaternion', frame=frame, group=pb.name)
        pb.keyframe_insert('location', frame=frame, group=pb.name)


def min_z(meshes):
    dg = bpy.context.evaluated_depsgraph_get()
    mz = 1e9
    for o in C.character_meshes(meshes):
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        mw = ev.matrix_world
        for v in me.vertices:
            z = (mw @ v.co).z
            if z < mz:
                mz = z
        ev.to_mesh_clear()
    return mz


def build_clip(arm, meshes, order, name, duration, pose_fn, loop):
    if arm.animation_data is None:
        arm.animation_data_create()
    for tr in arm.animation_data.nla_tracks:
        tr.mute = True
    arm.animation_data.action = None
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    frames = int(round(duration * FPS))
    recorded = []
    for f in range(frames + 1):
        t = f / frames if frames else 0.0
        if loop and f == frames:
            t = 0.0
        pose = pose_fn(t)
        apply_pose(arm, pose, order)
        mz = min_z(meshes)
        hm = pose.get('hips_move', (0.0, 0.0, 0.0))
        pose = dict(pose)
        pose['hips_move'] = (hm[0], hm[1], hm[2] - mz + GROUND_EPS)
        apply_pose(arm, pose, order)
        for _ in range(3):
            mz2 = min_z(meshes)
            if abs(mz2 - GROUND_EPS) < 0.0005:
                break
            hm = pose['hips_move']
            pose['hips_move'] = (hm[0], hm[1], hm[2] - mz2 + GROUND_EPS)
            apply_pose(arm, pose, order)
        recorded.append((f, pose))
    arm.animation_data.action = act
    for frame, pose in recorded:
        bpy.context.scene.frame_set(frame)
        apply_pose(arm, pose, order)
        key_all(arm, frame)
    for fc in C.action_fcurves(act):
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
    return frames


# ---------------------------------------------------------------------------
# Biped mobs (humanoid, reuses champion landmark fitting + skinning)
# ---------------------------------------------------------------------------

GAIT_STYLE = 'march'

def biped_locomotion(t, H, run=False, heavy=False):
    """Forward gait. Left leg forward at contact t=0.25; knee flexes while the foot swings forward.
    GAIT_STYLE selects a distinct mob gait: march, stomp, hobble, boss."""
    ph = 2 * math.pi * t
    s = math.sin(ph)
    k = H / 1.9
    if run:
        thigh, knee, arm_sw, bob, lean, elbow = 40, 66, 40, 0.06, 14, 60
    else:
        thigh, knee, arm_sw, bob, lean, elbow = 28, 46, 24, 0.035, 5, 18
    style = GAIT_STYLE
    sway_amp = 0.02
    roll = 0.0
    if style == 'march':
        # snappy bouncy march: short quick steps, high knee, pronounced bounce
        thigh *= 0.85
        knee *= 1.15
        bob = 0.055 if not run else 0.08
    elif style == 'stomp':
        # heavy stomping stride: larger vertical bob and torso sway
        thigh *= 0.75
        knee *= 0.6
        arm_sw *= 0.6
        bob = 0.11 if not run else 0.14
        sway_amp = 0.055
        roll = 7.0
    elif style == 'hobble':
        # hobbling / floating sway: little knee drive, big lateral sway
        thigh *= 0.7
        knee *= 0.45
        bob = 0.03 if not run else 0.045
        sway_amp = 0.07
        roll = 9.0
    elif style == 'boss':
        # heavy boss gait: slow wide stomp, big bob, shoulder roll
        thigh *= 0.8
        knee *= 0.55
        arm_sw *= 0.5
        bob = 0.13 if not run else 0.16
        sway_amp = 0.06
        roll = 8.0
        lean += 6
    elif heavy:
        thigh *= 0.7
        knee *= 0.55
        arm_sw *= 0.7
    pose = {}
    for side, sg in (('Left', 1.0), ('Right', -1.0)):
        sw = s * sg  # +1 => this leg forward (contact)
        pose[side + 'UpperLeg'] = [(X, deg(-(thigh * sw)))]
        swing_phase = math.cos(ph) * sg  # positive while this foot swings forward
        bend = 4 + knee * (max(0.0, swing_phase) ** 1.1)
        bend += (6 if not run else 10) * max(0.0, -sw)  # slight push-off bend
        pose[side + 'LowerLeg'] = [(X, deg(bend))]
        ankle = bend * 0.45 - (thigh * sw) * 0.35
        pose[side + 'Foot'] = [(X, deg(-ankle))]
        arm = -arm_sw * sw  # counter-swing
        pose[side + 'UpperArm'] = [(X, deg(-arm))]
        pose[side + 'LowerArm'] = [(X, deg(-(elbow + 6 * max(0.0, -arm / max(arm_sw, 1e-6)))))]
    bob_z = -bob * k * 0.5 * (1.0 - math.cos(2 * ph))
    sway = sway_amp * k * s
    hip_tw = (7 if not run else 10) * s
    pose['hips_move'] = (sway, 0.0, bob_z)
    pose['Hips'] = [(Z, deg(hip_tw)), (X, deg(lean * 0.25)), (Y, deg(roll * s))]
    pose['Spine'] = [(X, deg(lean * 0.35)), (Z, deg(-hip_tw * 0.45))]
    pose['Spine1'] = [(X, deg(lean * 0.25))]
    pose['Chest'] = [(X, deg(lean * 0.25)), (Z, deg(-hip_tw * 0.55))]
    pose['Head'] = [(X, deg(-lean * 0.55))]
    return pose


def biped_idle(t, H, heavy=False):
    ph = 2 * math.pi * t
    b = math.sin(ph)
    k = H / 1.9
    pose = {}
    amp = 1.6 if not heavy else 1.0
    pose['Spine'] = [(X, deg(amp * 0.6 * b))]
    pose['Chest'] = [(X, deg(-amp * b))]
    pose['Head'] = [(X, deg(0.8 * math.sin(ph + 0.6))), (Z, deg(2.0 * math.sin(ph)))]
    pose['Hips'] = [(Z, deg(1.2 * b))]
    pose['hips_move'] = (0.008 * k * b, 0.0, 0.0)
    for side, sg in (('Left', 1), ('Right', -1)):
        pose[side + 'UpperArm'] = [(X, deg(1.2 * b)), (Y, deg(sg * 1.5 * b))]
        pose[side + 'LowerArm'] = [(X, deg(-8 - 1.2 * b))]
    return pose


def _seg(a, b, x):
    if x <= a:
        return 0.0
    if x >= b:
        return 1.0
    u = (x - a) / (b - a)
    return u * u * (3 - 2 * u)


def biped_attack(t, H, heavy=False):
    wind = _seg(0.0, 0.30, t)
    swing = _seg(0.30, 0.52, t)
    back = _seg(0.64, 1.0, t)
    amp = 1.0 if not heavy else 0.85
    arm_pitch = (60 * wind - 135 * swing) * (1 - back) * amp
    twist = (20 * wind - 42 * swing) * (1 - back)
    pose = {}
    pose['RightUpperArm'] = [(X, deg(-arm_pitch)), (Z, deg(twist * 0.6))]
    pose['RightLowerArm'] = [(X, deg(-(20 * wind + 10 * swing) * (1 - back) - 8))]
    pose['LeftUpperArm'] = [(X, deg(-(-15 * wind + 30 * swing) * (1 - back)))]
    pose['LeftLowerArm'] = [(X, deg(-12))]
    pose['Chest'] = [(Z, deg(twist)), (X, deg(6 * swing * (1 - back)))]
    pose['Spine1'] = [(Z, deg(twist * 0.4))]
    pose['Spine'] = [(X, deg(6 * swing * (1 - back)))]
    pose['Hips'] = [(Z, deg(twist * 0.35))]
    pose['Head'] = [(Z, deg(-twist * 0.4))]
    step = math.sin(math.pi * min(1.0, t / 0.9)) if t < 0.9 else 0.0
    pose['RightUpperLeg'] = [(X, deg(-8 * step))]
    pose['LeftUpperLeg'] = [(X, deg(6 * step))]
    pose['hips_move'] = (0.0, -0.04 * (H / 1.9) * swing * (1 - back), 0.0)
    return pose


def biped_cast(t, H):
    gather = _seg(0.0, 0.35, t)
    thrust = _seg(0.35, 0.58, t)
    settle = _seg(0.72, 1.0, t)
    pose = {}
    pitch = (-30 * gather + 100 * thrust) * (1 - settle)
    bend = (50 * gather - 35 * thrust) * (1 - settle)
    for side, sg in (('Left', 1), ('Right', -1)):
        pose[side + 'UpperArm'] = [(X, deg(-pitch)), (Y, deg(sg * (-10 * gather + 4 * thrust) * (1 - settle)))]
        pose[side + 'LowerArm'] = [(X, deg(-max(0.0, bend) - 8 * thrust * (1 - settle) - 6))]
    lx = (-6 * gather * (1 - thrust) + 10 * thrust) * (1 - settle)
    pose['Spine'] = [(X, deg(lx * 0.4))]
    pose['Chest'] = [(X, deg(lx * 0.4))]
    pose['Head'] = [(X, deg(-lx * 0.3))]
    cr = (0.6 * gather + 0.4 * thrust) * (1 - settle)
    for side in ('Left', 'Right'):
        pose[side + 'UpperLeg'] = [(X, deg(-10 * cr))]
        pose[side + 'LowerLeg'] = [(X, deg(16 * cr))]
        pose[side + 'Foot'] = [(X, deg(-6 * cr))]
    pose['hips_move'] = (0.0, -0.03 * (H / 1.9) * thrust * (1 - settle), 0.0)
    return pose


# Manual leg fits for mobs whose stance defeats the champion leg detector.
# forest_golem stands in a wide diagonal stance: feet centred near (+0.72, -0.15) and
# (-0.60, +0.30); the detector put both leg bones near the midline (x +0.10 / -0.25),
# so the big outer feet were classed as "held weapons" and weighted to the arms,
# which tore the legs apart during strides.
LEG_OVERRIDES = {
    'forest_golem': {
        1: {'lx': 0.66, 'knee': (0.60, -0.16), 'ankle': (0.72, -0.14), 'y_front': -0.62, 'y_back': 0.24},
        -1: {'lx': -0.56, 'knee': (-0.50, 0.32), 'ankle': (-0.60, 0.32), 'y_front': -0.08, 'y_back': 0.74},
    },
}


def apply_leg_override(lm, ov):
    for s, o in ov.items():
        lm['legs'][s] = o['lx']
        c = lm['chains'][s]
        c['lx'] = o['lx']
        c['knee'] = (o['knee'][0], o['knee'][1])
        c['ankle'] = (o['ankle'][0], o['ankle'][1])
        c['y_front'] = o['y_front']
        c['y_back'] = o['y_back']


def rig_biped(name, meshes):
    P = C.world_points(meshes)
    lm = C.build_landmarks(P)
    if name in LEG_OVERRIDES:
        apply_leg_override(lm, LEG_OVERRIDES[name])
    B = C.skeleton_from_landmarks(lm)
    if name in LEG_OVERRIDES:
        # skeleton_from_landmarks clamps knee/ankle depth to the torso depth; diagonal
        # stances need the authored depths, so write the leg chains directly.
        H = lm['H']
        for s_, side in ((1, 'Left'), (-1, 'Right')):
            o = LEG_OVERRIDES[name][s_]
            hip = (o['lx'] * 0.85, lm['cy'], 0.50 * H)
            knee = (o['knee'][0], o['knee'][1], 0.285 * H)
            ankle = (o['ankle'][0], o['ankle'][1], 0.055 * H)
            yf, yb = o['y_front'], o['y_back']
            ball = (o['ankle'][0], yf + 0.35 * (yb - yf), 0.025 * H)
            tip = (o['ankle'][0], yf + 0.05 * (yb - yf), 0.02 * H)
            B[side + 'UpperLeg'] = (hip, knee, 'Hips')
            B[side + 'LowerLeg'] = (knee, ankle, side + 'UpperLeg')
            B[side + 'Foot'] = (ankle, ball, side + 'LowerLeg')
            B[side + 'ToeBase'] = (ball, tip, side + 'Foot')
    arm = C.create_armature(B)
    method = 'auto'
    if not C.try_auto_weights(meshes, arm):
        C.clear_skin(meshes)
        unweighted = C.fallback_skin(meshes, arm, B, lm)
        method = 'geodesic-capsule-fallback'
        log(name, 'fallback unweighted', unweighted)
    H = lm['H']
    global GAIT_STYLE
    GAIT_STYLE = {
        'lane_minion': 'march',
        'lane_elite': 'march',
        'forest_golem': 'stomp',
        'forest_shaman': 'hobble',
        'apex_behemoth': 'boss',
    }.get(name, 'march')
    heavy = name in ('forest_golem', 'apex_behemoth')
    log(name, 'biped skinning', method, 'H %.3f' % H, 'legs', {k: round(v, 3) for k, v in lm['legs'].items()})
    specs = [
        ('Idle', 2.0, lambda t: biped_idle(t, H, heavy), True),
        ('Walk', 0.9 if not heavy else 1.1, lambda t: biped_locomotion(t, H, False, heavy), True),
        ('Run', 0.6 if not heavy else 0.75, lambda t: biped_locomotion(t, H, True, heavy), True),
        ('Attack', 0.6, lambda t: biped_attack(t, H, heavy), False),
    ]
    if name == 'forest_shaman':
        specs.append(('Cast', 0.7, lambda t: biped_cast(t, H), False))
    return arm, C.BONES_ORDER, specs, B


# ---------------------------------------------------------------------------
# Quadruped (forest_stalker)
# ---------------------------------------------------------------------------

QUAD_ORDER = ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'Tail1', 'Tail2',
              'LeftFrontUpperLeg', 'LeftFrontLowerLeg', 'LeftFrontFoot',
              'RightFrontUpperLeg', 'RightFrontLowerLeg', 'RightFrontFoot',
              'LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot', 'LeftToeBase',
              'RightUpperLeg', 'RightLowerLeg', 'RightFoot', 'RightToeBase']

QUAD_PARENT = {
    'Hips': None, 'Spine': 'Hips', 'Chest': 'Spine', 'Neck': 'Chest', 'Head': 'Neck',
    'Tail1': 'Hips', 'Tail2': 'Tail1',
    'LeftFrontUpperLeg': 'Chest', 'LeftFrontLowerLeg': 'LeftFrontUpperLeg', 'LeftFrontFoot': 'LeftFrontLowerLeg',
    'RightFrontUpperLeg': 'Chest', 'RightFrontLowerLeg': 'RightFrontUpperLeg', 'RightFrontFoot': 'RightFrontLowerLeg',
    'LeftUpperLeg': 'Hips', 'LeftLowerLeg': 'LeftUpperLeg', 'LeftFoot': 'LeftLowerLeg', 'LeftToeBase': 'LeftFoot',
    'RightUpperLeg': 'Hips', 'RightLowerLeg': 'RightUpperLeg', 'RightFoot': 'RightLowerLeg', 'RightToeBase': 'RightFoot',
}


def cluster_xy(Q, radius):
    used = np.zeros(len(Q), bool)
    out = []
    for i in range(len(Q)):
        if used[i]:
            continue
        stack = [i]
        used[i] = True
        comp = [i]
        while stack:
            a = stack.pop()
            d = np.linalg.norm(Q[:, :2] - Q[a, :2], axis=1)
            for j in np.nonzero((d < radius) & (~used))[0]:
                used[j] = True
                stack.append(int(j))
                comp.append(int(j))
        out.append(Q[comp])
    return sorted(out, key=len, reverse=True)


def quad_landmarks(P):
    H = float(P[:, 2].max())
    low = P[P[:, 2] < 0.10 * H / 0.7 * 0.7 + 0.0]
    low = P[P[:, 2] < 0.12]
    clusters = [c for c in cluster_xy(low, 0.12) if len(c) >= 25]
    paws = [np.array([c[:, 0].mean(), c[:, 1].mean(), 0.0]) for c in clusters[:4]]
    if len(paws) < 4:
        raise RuntimeError('expected 4 paws, found %d' % len(paws))
    head = P[P[:, 1] < P[:, 1].min() + 0.25].mean(0)
    tail = P[P[:, 1] > P[:, 1].max() - 0.30].mean(0)
    fwd = head[:2] - tail[:2]
    fwd = fwd / np.linalg.norm(fwd)
    left = np.array([-fwd[1], fwd[0]])
    center = 0.5 * (head[:2] + tail[:2])

    def side_of(p):
        return float((p[:2] - center) @ left)
    paws_sorted = sorted(paws, key=lambda p: float((p[:2] - center) @ fwd))  # back -> front
    hind = paws_sorted[:2]
    front = paws_sorted[2:]
    legs = {}
    for pair, tag in ((front, 'Front'), (hind, 'Hind')):
        a, b = pair
        L, R = (a, b) if side_of(a) > side_of(b) else (b, a)
        legs['Left' + tag] = L
        legs['Right' + tag] = R
    return {'H': H, 'paws': legs, 'head': head, 'tail': tail, 'fwd': fwd, 'left': left, 'center': center}


def leg_chain_points(P, paw, top_z, H):
    """Follow a leg upward: centroid of leg vertices in horizontal slices."""
    pts = []
    cx, cy = float(paw[0]), float(paw[1])
    z = 0.06
    while z < top_z:
        sel = P[(np.abs(P[:, 2] - z) < 0.035) & ((P[:, 0] - cx) ** 2 + (P[:, 1] - cy) ** 2 < 0.20 ** 2)]
        if len(sel) >= 4:
            cx = float(np.median(sel[:, 0]))
            cy = float(np.median(sel[:, 1]))
            pts.append((cx, cy, z))
        z += 0.06
    return pts


def quad_skeleton(P, lm):
    H = lm['H']
    fwd = lm['fwd']
    B = {}
    legs = lm['paws']
    tops = {}
    for key, paw in legs.items():
        chain = leg_chain_points(P, paw, 0.62, H)
        tops[key] = chain
    # pelvis / chest centers from the tops of the hind / front legs
    def avg_top(keys):
        pts = []
        for kk in keys:
            ch = tops[kk]
            if ch:
                pts.append(ch[-1])
        return np.mean(np.array(pts), axis=0) if pts else None
    hind_top = avg_top(['LeftHind', 'RightHind'])
    front_top = avg_top(['LeftFront', 'RightFront'])
    body_z = 0.78
    pelvis = np.array([hind_top[0], hind_top[1], body_z])
    chest = np.array([front_top[0], front_top[1], body_z + 0.04])
    spine_mid = pelvis + (chest - pelvis) * 0.5
    head = lm['head']
    tail = lm['tail']
    neck_base = chest + (np.array([head[0], head[1], chest[2]]) - chest) * 0.45
    neck_base[2] = chest[2] + 0.06
    head_base = np.array([head[0], head[1], head[2] - 0.02]) + np.array([fwd[0], fwd[1], 0]) * 0.10
    head_tip = head_base + np.array([fwd[0], fwd[1], -0.15]) * 0.30
    tail_base = pelvis + (np.array([tail[0], tail[1], pelvis[2]]) - pelvis) * 0.35
    tail_mid = np.array([tail[0], tail[1], max(0.35, tail[2])]) * 0.5 + tail_base * 0.5
    tail_tip = np.array([tail[0], tail[1], max(0.25, tail[2] - 0.1)])
    B['Hips'] = (tuple(pelvis), tuple(spine_mid), None)
    B['Spine'] = (tuple(spine_mid), tuple(chest), 'Hips')
    chest_end = chest + (neck_base - chest) * 0.6
    B['Chest'] = (tuple(chest), tuple(chest_end), 'Spine')
    B['Neck'] = (tuple(chest_end), tuple(head_base), 'Chest')
    B['Head'] = (tuple(head_base), tuple(head_tip), 'Neck')
    B['Tail1'] = (tuple(tail_base), tuple(tail_mid), 'Hips')
    B['Tail2'] = (tuple(tail_mid), tuple(tail_tip), 'Tail1')
    for key, paw in legs.items():
        ch = tops[key]
        side = 'Left' if key.startswith('Left') else 'Right'
        front = key.endswith('Front')
        top = np.array(ch[-1]) if ch else np.array([paw[0], paw[1], 0.6])
        top[2] = 0.62
        # mid joint: front legs bend back at the wrist/elbow, hind legs bend forward at the hock
        mid_z = 0.30
        mid = None
        for p in ch:
            if abs(p[2] - mid_z) < 0.035:
                mid = np.array(p)
        if mid is None:
            mid = np.array([paw[0], paw[1], mid_z])
        ankle = np.array([paw[0], paw[1], 0.10])
        for p in ch:
            if abs(p[2] - 0.10) < 0.035:
                ankle = np.array(p)
        toe = ankle + np.array([fwd[0], fwd[1], 0.0]) * 0.14
        toe[2] = 0.03
        tip = toe + np.array([fwd[0], fwd[1], 0.0]) * 0.07
        if front:
            B[side + 'FrontUpperLeg'] = (tuple(top), tuple(mid), 'Chest')
            B[side + 'FrontLowerLeg'] = (tuple(mid), tuple(ankle), side + 'FrontUpperLeg')
            B[side + 'FrontFoot'] = (tuple(ankle), tuple(toe), side + 'FrontLowerLeg')
        else:
            B[side + 'UpperLeg'] = (tuple(top), tuple(mid), 'Hips')
            B[side + 'LowerLeg'] = (tuple(mid), tuple(ankle), side + 'UpperLeg')
            B[side + 'Foot'] = (tuple(ankle), tuple(toe), side + 'LowerLeg')
            B[side + 'ToeBase'] = (tuple(toe), tuple(tip), side + 'Foot')
    return B


def create_quad_armature(B):
    arm_data = bpy.data.armatures.new('Armature')
    arm = bpy.data.objects.new('Armature', arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for bn in QUAD_ORDER:
        h, t, p = B[bn]
        eb = arm_data.edit_bones.new(bn)
        eb.head = h
        eb.tail = t
        if (Vector(t) - Vector(h)).length < 1e-3:
            eb.tail = Vector(h) + Vector((0, 0, 0.05))
    for bn in QUAD_ORDER:
        p = B[bn][2]
        if p:
            arm_data.edit_bones[bn].parent = arm_data.edit_bones[p]
            arm_data.edit_bones[bn].use_connect = False
    for bn in QUAD_ORDER:
        arm_data.edit_bones[bn].align_roll(Vector((0, 0, 1)))
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm


def quad_skin(meshes, arm, B, lm):
    """Distance-to-bone weights (top 4) with leg/body gating, surface-graph smoothing not required for a beast."""
    P = C.world_points(meshes)
    n = len(P)
    names = QUAD_ORDER
    D = np.zeros((len(names), n))
    for bi, bn in enumerate(names):
        h, t, _ = B[bn]
        D[bi] = C.seg_distance(P, h, t)
    allowed = np.ones((len(names), n), dtype=bool)
    z = P[:, 2]
    fwd = lm['fwd']
    center = lm['center']
    left = lm['left']
    rel = P[:, :2] - center
    side = rel @ left
    along = rel @ fwd
    legs = lm['paws']
    for bi, bn in enumerate(names):
        if 'Leg' in bn or 'Foot' in bn or 'Toe' in bn:
            s = 1 if bn.startswith('Left') else -1
            allowed[bi] &= z < 0.80
            front = 'Front' in bn
            key = ('Left' if s == 1 else 'Right') + ('Front' if front else 'Hind')
            paw = legs[key]
            # Each leg vertex belongs to the leg whose paw is nearest in XY. The stalker's two
            # front paws are only ~0.38 m apart, so a fixed radius let the left and right
            # front legs share vertices and tore the front paws into sheets.
            d_own = np.linalg.norm(P[:, :2] - paw[:2], axis=1)
            nearest = np.ones(n, dtype=bool)
            for ok, op in legs.items():
                if ok == key:
                    continue
                d_o = np.linalg.norm(P[:, :2] - op[:2], axis=1)
                nearest &= d_own <= d_o + 0.03
            allowed[bi] &= nearest & (d_own < 0.55)
        if bn in ('Tail1', 'Tail2'):
            allowed[bi] &= along < -0.25
        if bn in ('Head', 'Neck'):
            allowed[bi] &= along > 0.25
        if bn in ('Hips', 'Spine', 'Chest'):
            allowed[bi] &= z > 0.40
    W = 1.0 / (D * D + 0.004) ** 1.6
    W[~allowed] = 0.0
    orphan = W.sum(axis=0) <= 0
    for i in np.nonzero(orphan)[0]:
        bi = names.index('Spine')
        W[bi, i] = 1.0
    for i in range(n):
        col = W[:, i]
        keep = np.argpartition(col, -4)[-4:]
        mask = np.zeros(len(col), dtype=bool)
        mask[keep] = True
        col[~mask] = 0.0
        col[col < col.max() * 0.03] = 0.0
        ss = col.sum()
        W[:, i] = col / ss if ss > 0 else col
    C.clear_skin(meshes)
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


def quad_locomotion(t, run=False):
    """Diagonal-pair trot. Hind LeftUpperLeg/LeftFoot drive the detector: the hind knee (stifle/hock chain)
    flexes while that hind foot swings forward."""
    ph = 2 * math.pi * t
    s = math.sin(ph)
    amp = 30 if not run else 42
    bend = 34 if not run else 48
    bob = 0.025 if not run else 0.05
    pose = {}
    # phase offsets: trot diagonal pairs (LF+RH) vs (RF+LH)
    limbs = {
        'LeftFront': (1.0, True),
        'RightHind': (1.0, False),
        'RightFront': (-1.0, True),
        'LeftHind': (-1.0, False),
    }
    for key, (sg, front) in limbs.items():
        side = 'Left' if key.startswith('Left') else 'Right'
        sw = s * sg  # +1 => limb forward
        swing_fwd = math.cos(ph) * sg  # + while this foot swings forward
        flex = bend * (max(0.0, swing_fwd) ** 1.1)
        if front:
            up, lo, ft = side + 'FrontUpperLeg', side + 'FrontLowerLeg', side + 'FrontFoot'
            # front limb hangs down: negative X rotation swings it forward (-Y)
            pose[up] = [(X, deg(-amp * sw))]
            # front lower leg folds backward (positive X) when lifted
            pose[lo] = [(X, deg(flex + 4))]
            pose[ft] = [(X, deg(-flex * 0.4 + amp * sw * 0.3))]
        else:
            up, lo, ft = side + 'UpperLeg', side + 'LowerLeg', side + 'Foot'
            pose[up] = [(X, deg(-amp * 0.9 * sw))]
            # hind lower leg folds forward (negative X) when lifted
            pose[lo] = [(X, deg(-(flex + 6)))]
            pose[ft] = [(X, deg(flex * 0.5 - amp * sw * 0.25))]
    bob_z = -bob * 0.5 * (1.0 - math.cos(2 * ph))
    pose['hips_move'] = (0.0, 0.0, bob_z)
    pose['Spine'] = [(Z, deg(3 * s))]
    pose['Chest'] = [(X, deg((7 if not run else 11) * math.cos(2 * ph)))]
    pose['Spine'] = [(X, deg((5 if not run else 8) * math.cos(2 * ph + 0.6))), (Z, deg(3 * s))]
    pose['Neck'] = [(X, deg(-2 * math.cos(2 * ph)))]
    pose['Head'] = [(X, deg(2 * math.cos(2 * ph)))]
    pose['Tail1'] = [(Z, deg(10 * s))]
    pose['Tail2'] = [(Z, deg(12 * math.sin(ph - 0.6)))]
    if run:
        pose['Neck'] = [(X, deg(6 - 3 * math.cos(2 * ph)))]
    return pose


def quad_idle(t):
    ph = 2 * math.pi * t
    b = math.sin(ph)
    pose = {}
    pose['Chest'] = [(X, deg(-1.2 * b))]
    pose['Neck'] = [(X, deg(1.5 * b))]
    pose['Head'] = [(Z, deg(3.0 * math.sin(ph))), (X, deg(1.0 * b))]
    pose['Tail1'] = [(Z, deg(12 * math.sin(ph)))]
    pose['Tail2'] = [(Z, deg(16 * math.sin(ph - 0.7)))]
    for side in ('Left', 'Right'):
        pose[side + 'FrontLowerLeg'] = [(X, deg(3))]
        pose[side + 'LowerLeg'] = [(X, deg(-4))]
    return pose


def quad_attack(t):
    crouch = _seg(0.0, 0.30, t)
    lunge = _seg(0.30, 0.50, t)
    back = _seg(0.62, 1.0, t)
    pose = {}
    # bite: head pulls back / up, then snaps forward and down, jaw implied by head pitch
    pitch = (-22 * crouch + 50 * lunge) * (1 - back)
    pose['Head'] = [(X, deg(pitch))]
    pose['Neck'] = [(X, deg(pitch * 0.6 - 8 * crouch * (1 - back)))]
    pose['Chest'] = [(X, deg((6 * crouch - 10 * lunge) * (1 - back)))]
    pose['Spine'] = [(X, deg((4 * crouch - 6 * lunge) * (1 - back)))]
    for side in ('Left', 'Right'):
        pose[side + 'FrontUpperLeg'] = [(X, deg((-14 * crouch + 34 * lunge) * (1 - back)))]
        pose[side + 'FrontLowerLeg'] = [(X, deg(10 + 18 * crouch * (1 - lunge) * (1 - back)))]
        pose[side + 'UpperLeg'] = [(X, deg(10 * crouch * (1 - back)))]
        pose[side + 'LowerLeg'] = [(X, deg(-6 - 14 * crouch * (1 - back)))]
    pose['Tail1'] = [(X, deg(-10 * lunge * (1 - back)))]
    pose['hips_move'] = (0.0, -0.10 * lunge * (1 - back) + 0.03 * crouch * (1 - lunge), 0.0)
    return pose


def rig_quad(name, meshes):
    P = C.world_points(meshes)
    lm = quad_landmarks(P)
    B = quad_skeleton(P, lm)
    for bn in QUAD_ORDER:
        log('  bone', bn, tuple(round(float(v), 3) for v in B[bn][0]), '->', tuple(round(float(v), 3) for v in B[bn][1]))
    for kk, p in lm['paws'].items():
        log('  paw', kk, tuple(round(float(v), 3) for v in p))
    arm = create_quad_armature(B)
    unw = quad_skin(meshes, arm, B, lm)
    log(name, 'quadruped skinning distance-fallback unweighted', unw)
    specs = [
        ('Idle', 2.0, quad_idle, True),
        ('Walk', 0.8, lambda t: quad_locomotion(t, False), True),
        ('Run', 0.5, lambda t: quad_locomotion(t, True), True),
        ('Attack', 0.6, quad_attack, False),
    ]
    return arm, QUAD_ORDER, specs, B


# ---------------------------------------------------------------------------

def process(inp, out):
    name = os.path.splitext(os.path.basename(inp))[0]
    meshes = import_keep(inp)
    P = C.world_points(meshes)
    log(name, 'bounds z %.3f..%.3f height %.3f' % (P[:, 2].min(), P[:, 2].max(), P[:, 2].max() - P[:, 2].min()))
    if name == 'forest_stalker':
        arm, order, specs, B = rig_quad(name, meshes)
    else:
        arm, order, specs, B = rig_biped(name, meshes)
    bpy.context.scene.render.fps = FPS
    end = 1
    for clip, dur, fn, loop in specs:
        frames = build_clip(arm, meshes, order, clip, dur, fn, loop)
        end = max(end, frames)
    reset_pose(arm)
    bpy.context.scene.frame_start = 0
    bpy.context.scene.frame_end = end
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    C.export_glb(out)
    log('WROTE', out, 'bones', len(order), 'clips', [s[0] for s in specs])


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if len(argv) >= 3 and argv[0] == '--batch':
        indir, outdir = argv[1], argv[2]
        only = set(argv[3:])
        for f in sorted(os.listdir(indir)):
            if f.endswith('.glb') and (not only or f in only or f[:-4] in only):
                process(os.path.join(indir, f), os.path.join(outdir, f))
    elif len(argv) >= 2:
        process(argv[0], argv[1])
    else:
        print(__doc__)
        sys.exit(2)


if __name__ == '__main__':
    main()
