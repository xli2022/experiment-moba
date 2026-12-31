import type { Object3D } from 'three';
import type { Unit } from '../game/units';

// The simulation owns translation, facing and hit timing. Articulation is
// local to a cloned model, including the two mirrored halves of a gait.
export function pose(
  root: Object3D,
  u: Unit,
  step: number,
  walking: boolean,
  time: number,
  windup: number,
  hit: number,
) {
  const engine = u.kind === 'minion' && u.troop === 'siege';
  const wave = Math.sin(time * 2.6 + u.id * 1.7);
  const swing = walking ? Math.sin(step) : 0;
  const stride =
    u.monsterKind === 'wolf' || u.monsterKind === 'wolfLarge'
      ? 0.31
      : u.kind === 'monster'
        ? 0.14
        : 0.44;
  const beat = wave * (u.monsterKind === 'drake' || u.monsterKind === 'elder' ? 0.14 : 0.24);
  root.rotation.x = engine ? 0 : 0.019 * wave - 0.116 * windup + 0.146 * hit;
  root.rotation.z = engine ? 0 : swing * 0.047;
  root.position.y = engine ? 0 : Math.abs(swing) * (u.monsterKind === 'gromp' ? 0.28 : 0.062);
  for (const joint of root.children) {
    switch (joint.name) {
      case 'wingL':
      case 'wingR':
        joint.rotation.z = (joint.name === 'wingL' ? -1 : 1) * (beat + 0.28 * windup - 0.33 * hit);
        break;
      case 'tail':
        joint.rotation.y = wave * 0.22 + swing * 0.19;
        break;
      case 'jaw':
        joint.rotation.x = 0.063 + 0.047 * wave + 0.31 * windup + 0.16 * hit;
        break;
      case 'weapon':
        joint.rotation.x =
          0.07 +
          0.08 * wave -
          swing * 0.22 -
          windup * 0.54 +
          hit * (u.troop === 'caster' ? 0.46 : 1.26);
        break;
      case 'barrel':
        joint.rotation.x = -0.09 * windup + 0.07 * hit;
        joint.position.z = -0.26 * hit;
        break;
      case 'wheel':
        joint.rotation.x = step;
        break;
      case 'left':
      case 'right':
        joint.rotation.x = (joint.name === 'left' ? 1 : -1) * swing * stride;
        break;
    }
  }
}
