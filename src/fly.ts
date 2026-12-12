// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

// Flying. The pointer steers (toward where it is, faster the further from the middle), the
// wheel, a pinch or the arrow keys push forward and back, circling the pointer rolls. Left
// alone, it steers itself along a wandering line and turns away from walls; where a site has an
// autopilot, it also turns toward what that last touched (S.aim).
//
// Pilot works out the turning and the push; it knows nothing about the space. Flight applies
// them in ordinary flat space, where speed is measured against how much room there is: in a
// fractal that means you slow as you come close to anything, so you can keep falling into
// finer and finer detail and never arrive. The curved world has its own way of moving and
// uses Pilot alone.
import { Matrix3, Quaternion, Vector3 } from "three";
import { clamp, damp, S } from "./state";

export class Pilot {
  /** Turning rates in radians per second, and the push forward (-1..1, or -2.2..2.2 with shift held). */
  yaw = 0;
  pitch = 0;
  roll = 0;
  push = 0;
  /** 0 while the visitor is flying, 1 when the site has taken over. */
  auto = 0;
  private dodge = 0;

  /** `tight` is 0 with open space ahead and 1 with a wall in the face. */
  update(dt: number, tight: number): void {
    const auto = clamp((S.idle - 2.5) / 3);
    this.auto = auto;
    let wantYaw = 0;
    let wantPitch = 0;
    if (S.steering && auto < 1) {
      const dead = 0.14;
      const sx = Math.sign(S.pointer.x) * Math.max(0, Math.abs(S.pointer.x) - dead);
      const sy = Math.sign(S.pointer.y) * Math.max(0, Math.abs(S.pointer.y) - dead);
      wantYaw = sx * 1.25 * (1 - auto);
      wantPitch = sy * 0.95 * (1 - auto);
    }
    // Left alone it wanders, and turns aside when something is close in front.
    const t = S.t;
    wantYaw += auto * (Math.sin(t * 0.23) * 0.3 + Math.sin(t * 0.071 + 2) * 0.25);
    wantPitch += auto * Math.sin(t * 0.17 + 1) * 0.16;
    // Toward what the autopilot touched, as the pointer would steer there.
    wantYaw += auto * S.aiming * S.aim.x * 1.25;
    wantPitch += auto * S.aiming * S.aim.y * 0.95;
    this.dodge = damp(this.dodge, auto * clamp(tight), 0.3, dt);
    wantYaw += this.dodge * 1.6 * (Math.sin(t * 0.05) > 0 ? 1 : -1);
    wantYaw += S.strafe * 0.9;

    this.yaw = damp(this.yaw, wantYaw, 0.18, dt);
    this.pitch = damp(this.pitch, wantPitch, 0.18, dt);
    this.roll = damp(this.roll, S.swirl * 1.4 + S.gravity.x * 0.6, 0.3, dt);
    // The wheel and a pinch give a shove that fades; the arrows hold it.
    this.push = clamp(S.depthVel * 0.55 + S.thrust, -1, 1) * (S.boost ? 2.2 : 1);
  }
}

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
const turn = new Quaternion();
const push = new Vector3();

export class Flight {
  readonly pilot = new Pilot();
  readonly pos = new Vector3();
  readonly quat = new Quaternion();
  readonly vel = new Vector3();
  /** The camera's right, up and forward as the columns of a matrix, for shaders. */
  readonly basis = new Matrix3();
  readonly forward = new Vector3(0, 0, 1);
  readonly right = new Vector3(1, 0, 0);
  readonly up = new Vector3(0, 1, 0);
  /** How fast it cruises with nothing pressed, and at full push, in room-sizes per second. */
  cruise = 0.12;
  top = 1.1;

  /**
   * One frame. `room` is how far the nearest surface is (speed is in units of it) and `ahead`
   * how far the world is straight in front. Returns how hard the visitor is pushing (-1..1, or -2.2..2.2 with shift held).
   */
  update(dt: number, room: number, ahead: number): number {
    const pilot = this.pilot;
    pilot.update(dt, 1 - ahead / (room * 6 + 1e-4));
    turn.setFromAxisAngle(Y, pilot.yaw * dt);
    this.quat.multiply(turn);
    turn.setFromAxisAngle(X, -pilot.pitch * dt);
    this.quat.multiply(turn);
    turn.setFromAxisAngle(Z, pilot.roll * dt);
    this.quat.multiply(turn).normalize();

    this.right.copy(X).applyQuaternion(this.quat);
    this.up.copy(Y).applyQuaternion(this.quat);
    this.forward.copy(Z).applyQuaternion(this.quat);
    this.basis.set(this.right.x, this.up.x, this.forward.x, this.right.y, this.up.y, this.forward.y, this.right.z, this.up.z, this.forward.z);

    const speed = (this.cruise * (0.35 + 0.65 * pilot.auto + S.bass) + pilot.push * this.top) * room;
    push.copy(this.forward).multiplyScalar(speed);
    this.vel.x = damp(this.vel.x, push.x, 0.12, dt);
    this.vel.y = damp(this.vel.y, push.y, 0.12, dt);
    this.vel.z = damp(this.vel.z, push.z, 0.12, dt);
    this.pos.addScaledVector(this.vel, dt);
    return pilot.push;
  }
}
