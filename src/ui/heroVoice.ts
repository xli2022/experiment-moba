import type { HeroId } from '../game/heroes';
import { voiceRegions } from './voiceBank';

export type VoiceCue = 'select' | 'move' | 'cast' | 'kill' | 'death';
type Clip = readonly [start: number, length: number];
const { fee, lancelot, azura, masamune, efrigid, connie, leif, yan, hogan, bolton } = voiceRegions;

export const lines: Record<HeroId, Record<VoiceCue, Clip[]>> = {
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
  connie: {
    select: [connie.TheForestIsMyFriend03, connie.FearTheGlade01, connie.Fine02],
    move: [connie.IfYouSaySo02, connie.IfIMust02, connie.Fine02],
    cast: [connie.FearTheGlade01, connie.TheForestIsMyFriend03],
    kill: [connie.Sigh02, connie.FearTheGlade01],
    death: [connie.Death02, connie.Death03, connie.Death04],
  },
  leif: {
    select: [leif.ItsLayf, leif.RedbeardsAreAlwaysReady, leif.MyHammerIsYours],
    move: [leif.HowCanIHelp, leif.NeedSomethingForged, leif.ShortNoImstocky],
    cast: [leif.ItsRedHot, leif.IllNeedaBiggerHammer, leif.MyHammerIsYours],
    kill: [leif.RedbeardsAreAlwaysReady, leif.ItsRedHot],
    death: [leif.ToVahallaIReturn, leif.DeathGrunt],
  },
  yan: {
    select: [yan.TimeIsMagicNotMoney, yan.AWomanNeverTellsHerSecrets, yan.KnowledgeNeverHurts],
    move: [yan.ThisWillBeGoodResearch, yan.SpinTheClocksForward, yan.KnowledgeNeverHurts],
    cast: [yan.IllRewindTime, yan.SpinTheClocksForward, yan.ThatsAParadox],
    kill: [yan.YouDontHaveTime, yan.ThatsAParadox],
    death: [yan.IThoughtIHadMoreTime, yan.IveGotToGoBack],
  },
  hogan: {
    select: [hogan.WereReady03, hogan.WereATeam01, hogan.WereReady05],
    move: [hogan.HereWeGo04, hogan.OnOurWay06, hogan.LetsDoIt03],
    cast: [hogan.PigsAway05, hogan.GetmBuddy04, hogan.GoLong01],
    kill: [hogan.ThisIsFun01, hogan.WereATeam01],
    death: [hogan.Death02, hogan.Death05, hogan.Death07],
  },
  bolton: {
    select: [bolton.AStormisComing01, bolton.MagicIsSuperior01, bolton.CallTheStorm01],
    move: [bolton.LighteningFast01, bolton.SuperiorMove01],
    cast: [bolton.CallTheStorm01, bolton.AStormisComing01, bolton.Shocking01],
    kill: [bolton.Shocking01, bolton.MagicIsSuperior01],
    death: [bolton.SoundOfDeath01, bolton.SoundOfDeath02, bolton.SoundOfDeath03],
  },
};

// Cycle through the takes for each event, starting with the hero's introduction.
const positions = new Map<Clip[], number>();
export function nextLine(hero: HeroId, cue: VoiceCue): Clip {
  const choices = lines[hero][cue];
  const index = positions.get(choices) ?? 0;
  positions.set(choices, (index + 1) % choices.length);
  return choices[index];
}
