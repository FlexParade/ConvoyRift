using ConvoyRift.Data;
using ConvoyRift.Gameplay;
using UnityEngine;

namespace ConvoyRift.Combat
{
    /// <summary>
    /// Projectile that either flies straight (skillshots, autos, turret shots) or homes onto a target.
    /// Convoy gunman shots use homing with a slow speed and heavy damage.
    /// </summary>
    public class HomingProjectile : MonoBehaviour
    {
        public Core.MatchManager match;
        public IDamageable target;
        public Team team;
        public object source;
        public float damage;
        public DamageType damageType = DamageType.Physical;
        public float speed = 8f;
        public float turnRateDeg = 220f;
        public bool homing;
        public float radius = 0.35f;
        public float life = 6f;
        public float maxDistance = 40f;
        public Vector3 direction = Vector3.forward;
        public bool revealBushes;
        public Color color = Color.white;
        public System.Action<IDamageable> onHit;

        Vector3 start;
        TrailRenderer trail;

        public void Setup(Core.MatchManager m, Vector3 origin, Vector3 dir, Color c, float size)
        {
            match = m;
            start = origin;
            transform.position = origin;
            direction = dir.sqrMagnitude > 1e-5f ? dir.normalized : Vector3.forward;
            color = c;
            transform.localScale = Vector3.one * size;
            var rend = GetComponent<Renderer>();
            if (rend != null)
            {
                var mat = World.MapBuilder.MakeMat(c);
                if (mat.HasProperty("_EmissionColor")) { mat.EnableKeyword("_EMISSION"); mat.SetColor("_EmissionColor", c * 2f); }
                rend.sharedMaterial = mat;
            }
            trail = gameObject.AddComponent<TrailRenderer>();
            trail.time = 0.25f;
            trail.startWidth = size * 0.6f;
            trail.endWidth = 0f;
            trail.material = World.MapBuilder.MakeMat(c);
            trail.startColor = c;
            trail.endColor = new Color(c.r, c.g, c.b, 0f);
        }

        void Update()
        {
            float dt = Time.deltaTime;
            life -= dt;
            if (life <= 0f || match == null || !match.Running) { Destroy(gameObject); return; }

            if (homing && target != null && target.Alive)
            {
                Vector3 tp = new Vector3(target.Position.x, 1.1f, target.Position.y);
                Vector3 want = (tp - transform.position).normalized;
                direction = Vector3.RotateTowards(direction, want, turnRateDeg * Mathf.Deg2Rad * dt, 0f).normalized;
            }
            transform.position += direction * speed * dt;
            transform.rotation = Quaternion.LookRotation(direction, Vector3.up);

            if (Vector3.Distance(start, transform.position) > maxDistance) { Destroy(gameObject); return; }

            Vector2 p = new Vector2(transform.position.x, transform.position.z);
            if (homing && target != null)
            {
                if (target.Alive && Vector2.Distance(p, target.Position) <= radius + target.Radius)
                    Hit(target);
                return;
            }
            var hit = match.FindHostileAt(p, team, radius, source);
            if (hit != null) Hit(hit);
        }

        void Hit(IDamageable victim)
        {
            victim.TakeDamage(damage, damageType, source);
            if (revealBushes && match != null) match.RevealBushesAt(new Vector2(transform.position.x, transform.position.z), 1.5f, team);
            if (onHit != null) onHit(victim);
            if (match != null) match.SpawnImpact(transform.position, color);
            Destroy(gameObject);
        }
    }
}
