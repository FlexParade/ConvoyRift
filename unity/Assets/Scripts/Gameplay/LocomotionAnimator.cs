using System.Collections.Generic;
using UnityEngine;

namespace ConvoyRift.Gameplay
{
    public enum LocomotionState { Idle, Walk, Run, CrouchIdle, CrouchWalk, Attack, Cast, Death }

    /// <summary>
    /// Drives skeletal clips imported from the rigged Meshy GLBs (Idle, Walk, Run, CrouchIdle, CrouchWalk, Attack, Cast)
    /// with short crossfades, and scales walk/run playback to ground speed so feet do not skate.
    /// When a model has no clips (fallback primitives or still-loading GLBs) it applies a light procedural
    /// bob/lean so movement still reads.
    /// </summary>
    public class LocomotionAnimator : MonoBehaviour
    {
        public Animation animation;
        public Transform model;
        public float naturalWalkSpeed = 2.8f;
        public float naturalRunSpeed = 5.2f;
        public float crossfade = 0.14f;

        readonly HashSet<string> available = new HashSet<string>();
        LocomotionState current = LocomotionState.Idle;
        float actionTimer;
        float bobPhase;
        Vector3 modelBasePos;
        Quaternion modelBaseRot;
        bool hasClips;

        public void Bind(GameObject modelRoot, Animation anim)
        {
            model = modelRoot != null ? modelRoot.transform : transform;
            animation = anim;
            available.Clear();
            if (animation != null)
            {
                foreach (AnimationState st in animation)
                {
                    available.Add(st.name);
                    st.wrapMode = (st.name.Contains("Attack") || st.name.Contains("Cast")) ? WrapMode.Once : WrapMode.Loop;
                }
            }
            hasClips = available.Count > 0;
            modelBasePos = model.localPosition;
            modelBaseRot = model.localRotation;
            current = LocomotionState.Idle;
            PlayLoop(ClipFor(LocomotionState.Idle), 0f);
        }

        string ClipFor(LocomotionState s)
        {
            string want = s.ToString();
            if (available.Contains(want)) return want;
            // tolerate prefixes such as "Armature|Walk"
            foreach (var n in available) if (n.EndsWith(want)) return n;
            if (s == LocomotionState.Run && available.Contains("Walk")) return "Walk";
            if (s == LocomotionState.CrouchWalk && available.Contains("Walk")) return "Walk";
            if (s == LocomotionState.CrouchIdle && available.Contains("Idle")) return "Idle";
            if (s == LocomotionState.Cast && available.Contains("Attack")) return "Attack";
            if (available.Contains("Idle")) return "Idle";
            return null;
        }

        void PlayLoop(string clip, float fade)
        {
            if (animation == null || clip == null) return;
            if (fade > 0f) animation.CrossFade(clip, fade);
            else animation.Play(clip);
        }

        public void PlayAction(LocomotionState action, float duration)
        {
            if (action != LocomotionState.Attack && action != LocomotionState.Cast && action != LocomotionState.Death) return;
            actionTimer = Mathf.Max(0.2f, duration);
            current = action;
            string clip = ClipFor(action);
            if (animation != null && clip != null)
            {
                var st = animation[clip];
                if (st != null)
                {
                    st.time = 0f;
                    st.speed = st.length > 0.01f ? Mathf.Clamp(st.length / actionTimer, 0.6f, 2.5f) : 1f;
                }
                animation.CrossFade(clip, 0.08f);
            }
        }

        /// <summary>Called every frame with the unit's ground speed and stance.</summary>
        public void Tick(float groundSpeed, bool crouching, bool sprinting, float dt)
        {
            if (model == null) return;
            if (actionTimer > 0f)
            {
                actionTimer -= dt;
                if (actionTimer > 0f) { Procedural(groundSpeed, crouching, dt); return; }
                current = (LocomotionState)(-1);
            }

            LocomotionState want;
            bool moving = groundSpeed > 0.15f;
            if (crouching) want = moving ? LocomotionState.CrouchWalk : LocomotionState.CrouchIdle;
            else if (!moving) want = LocomotionState.Idle;
            else if (sprinting || groundSpeed > 3.7f) want = LocomotionState.Run;
            else want = LocomotionState.Walk;

            if (want != current)
            {
                current = want;
                PlayLoop(ClipFor(want), crossfade);
            }

            if (animation != null && moving)
            {
                string clip = ClipFor(want);
                if (clip != null)
                {
                    var st = animation[clip];
                    if (st != null)
                    {
                        float natural = (want == LocomotionState.Run) ? naturalRunSpeed : naturalWalkSpeed;
                        st.speed = Mathf.Clamp(groundSpeed / Mathf.Max(0.5f, natural), 0.6f, 3.2f);
                    }
                }
            }
            Procedural(groundSpeed, crouching, dt);
        }

        void Procedural(float groundSpeed, bool crouching, float dt)
        {
            if (model == null) return;
            bool moving = groundSpeed > 0.15f;
            if (!hasClips)
            {
                if (moving) bobPhase += dt * groundSpeed * 3.2f;
                float bob = moving ? Mathf.Abs(Mathf.Sin(bobPhase)) * 0.06f : Mathf.Sin(Time.time * 1.8f) * 0.015f;
                float lean = moving ? Mathf.Clamp(groundSpeed * 1.2f, 0f, 7f) : 0f;
                model.localPosition = modelBasePos + new Vector3(0f, bob - (crouching ? 0.25f : 0f), 0f);
                model.localRotation = modelBaseRot * Quaternion.Euler(lean, 0f, moving ? Mathf.Sin(bobPhase) * 2.5f : 0f);
            }
            else
            {
                float targetCrouch = crouching ? 0f : 0f;
                model.localPosition = Vector3.Lerp(model.localPosition, modelBasePos + new Vector3(0f, targetCrouch, 0f), 1f - Mathf.Exp(-10f * dt));
            }
        }
    }
}
