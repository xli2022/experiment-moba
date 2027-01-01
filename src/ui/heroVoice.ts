import type { HeroId } from '../game/heroes';
import { voiceRegions } from './voiceBank';

export type VoiceCue = 'select' | 'move' | 'cast' | 'kill' | 'death';
type Clip = readonly [start: number, length: number];
const { fee, lancelot, azura, masamune, efrigid } = voiceRegions;

export const lines = {
  fee: {
    select: [fee.ImReady03, fee.ILoveAChallenge07, fee.AllSet01],
    move: [fee.AllSet01, fee.AnytimeNow02],
    cast: [fee.ArrowsSolveProblems06, fee.ILoveAChallenge07],
    kill: [fee.TooEasy01, fee.TooEasy02],
    death: [fee.SoundOfDeath02, fee.SoundOfDeath05, fee.SoundOfDeath06],
  },
  lancelot: {
    select: [lancelot.LoyaltyAlways01, lancelot.ToProtect01, lancelot.Valor01],
    move: [lancelot.Onward01, lancelot.Steadfast02, lancelot.ToProtect01],
    cast: [lancelot.HaveNoFear01, lancelot.OnGuard01, lancelot.ForTheKing01],
    kill: [lancelot.ForTheKing01, lancelot.Valor01],
    death: [lancelot.SoundOfDeath01, lancelot.SoundOfDeath02, lancelot.SoundOfDeath04],
  },
  azura: {
    select: [azura.ImAzura, azura.WatashiWaAzuraDesu, azura.ILoveTheMoonlight],
    move: [azura.HaiIkimasu, azura.ThisWorldIsBeautiful, azura.IsntTheMoonBeautiful],
    cast: [azura.SakuraPower, azura.SakuraNoChikara],
    kill: [azura.SakuraNoChikara, azura.SakuraPower],
    death: [azura.ImSorry, azura.GomenNasai],
  },
  masamune: {
    select: [masamune.MyBladeAwaits02, masamune.GiveMeAMark03],
    move: [masamune.Silently05, masamune.WithoutASound07, masamune.InTheShadows03],
    cast: [masamune.InTheShadows03, masamune.TheyllNeverKnow01],
    kill: [masamune.TheyllNeverKnow01, masamune.WithoutASound07],
    death: [masamune.Death01, masamune.Death05, masamune.Death10],
  },
  efrigid: {
    select: [efrigid.IceToMeetYou, efrigid.MyHeartIsFrozen, efrigid.WinterIsComing],
    move: [efrigid.Coldly, efrigid.LetItSnow, efrigid.StopGlobalWarming],
    cast: [efrigid.Avalanche, efrigid.LetItGo, efrigid.LetItSnow],
    kill: [efrigid.ColdAsIce, efrigid.IScreamYouScream],
    death: [efrigid.Death1, efrigid.Death2, efrigid.Death3],
  },
} satisfies Record<HeroId, Record<VoiceCue, Clip[]>>;

// Cycle through the takes for each event, starting with the hero's introduction.
const positions = new Map<Clip[], number>();
export function nextLine(hero: HeroId, cue: VoiceCue) {
  const choices = lines[hero][cue];
  const index = positions.get(choices) ?? 0;
  positions.set(choices, (index + 1) % choices.length);
  return choices[index];
}
