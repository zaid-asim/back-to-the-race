import RAPIER from '@dimforge/rapier3d-compat';

/**
 * Real Rust-to-WASM Rapier3D Physics World for "Back To The Race":
 * - Runs authentic rigid-body dynamics for smashed destructible cones & steel barrels
 * - Uses per-prop ground height planes beneath elevated track segments
 * - Exposes clean reset / dispose hooks so track swaps never leak WASM memory
 */
export class RapierPhysicsWorld {
  constructor() {
    this.RAPIER = null;
    this.world = null;
    this.ready = false;
    this.dynamicProps = new Map(); // destructible obj -> { body, groundBody }
    this.version = '';
  }

  async init() {
    await RAPIER.init();
    this.RAPIER = RAPIER;
    this.version = RAPIER.version();
    this.resetWorld();
    this.ready = true;
    return this.version;
  }

  resetWorld() {
    if (!this.RAPIER) return;
    if (this.world) {
      this.dynamicProps.clear();
      this.world.free();
    }
    this.world = new this.RAPIER.World({ x: 0.0, y: -24.5, z: 0.0 });
  }

  /**
   * Launches a smashed cone or barrel as a genuine Rapier3D rigid body with
   * authentic mass, impulse, torque spin, friction, restitution, and floor bounce.
   */
  spawnDebrisBody(destructible, impulseVec, torqueVec, roadY) {
    if (!this.ready || !this.world) return false;
    const R = this.RAPIER;
    const p = destructible.mesh.position;

    // Lightweight local road collision slab under the launch path
    const groundDesc = R.RigidBodyDesc.fixed().setTranslation(p.x, roadY - 0.5, p.z);
    const groundBody = this.world.createRigidBody(groundDesc);
    this.world.createCollider(
      R.ColliderDesc.cuboid(90, 0.5, 90).setFriction(0.72).setRestitution(0.32),
      groundBody
    );

    const isBarrel = destructible.mesh.geometry?.type === 'CylinderGeometry';
    const bodyDesc = R.RigidBodyDesc.dynamic()
      .setTranslation(p.x, Math.max(p.y, roadY + 0.55), p.z)
      .setLinearDamping(0.32)
      .setAngularDamping(0.45);
    const body = this.world.createRigidBody(bodyDesc);

    const colliderDesc = isBarrel
      ? R.ColliderDesc.cylinder(0.52, 0.38).setMass(4.5).setRestitution(0.38).setFriction(0.62)
      : R.ColliderDesc.cylinder(0.42, 0.28).setMass(1.4).setRestitution(0.44).setFriction(0.65);
    this.world.createCollider(colliderDesc, body);

    body.applyImpulse({ x: impulseVec.x, y: impulseVec.y, z: impulseVec.z }, true);
    body.applyTorqueImpulse({ x: torqueVec.x, y: torqueVec.y, z: torqueVec.z }, true);

    this.dynamicProps.set(destructible, { body, groundBody, age: 0 });
    return true;
  }

  removeDebris(destructible) {
    const entry = this.dynamicProps.get(destructible);
    if (!entry || !this.world) return;
    this.world.removeRigidBody(entry.body);
    this.world.removeRigidBody(entry.groundBody);
    this.dynamicProps.delete(destructible);
  }

  step(dt) {
    if (!this.ready || !this.world) return;
    if (this.dynamicProps.size === 0) return;

    this.world.timestep = dt;
    this.world.step();

    for (const [d, entry] of this.dynamicProps.entries()) {
      entry.age += dt;
      const t = entry.body.translation();
      const r = entry.body.rotation();
      d.mesh.position.set(t.x, t.y, t.z);
      d.mesh.quaternion.set(r.x, r.y, r.z, r.w);

      if (entry.age > 6.0) {
        this.removeDebris(d);
      }
    }
  }
}
