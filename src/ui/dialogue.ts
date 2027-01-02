import { HZ } from '../game/commands';
import type { Game, Unit } from '../game/game';
import { near, teamNames } from '../game/map';
import { commentary, recording, type Cue } from './commentaryBank';
import { byTeam, health, matchup, location, reuseTicks, who } from './coverage';
import { isAnalyst, secondsFor } from './spoken';
import type { Call } from './narration';

type History = ReadonlyMap<Cue, number>;

const analyst = (cue: Cue) => recording(cue) === 'analyst';

// Each group is ordered by relevance. Reserve the oldest take for when
// a live result has to be called even if every variant has been used.
export function oldest(played: History, takes: Cue[]): Cue {
  const last = (cue: Cue) => played.get(cue) ?? -Infinity;
  return takes.reduce((a, b) => (last(a) <= last(b) ? a : b));
}

function turn(g: Game, current: Call, played: History) {
  const fresh = (key: Cue) =>
    key !== current.cue && g.tick - (played.get(key) ?? -Infinity) >= reuseTicks;
  const other = (key: Cue) => analyst(key) !== isAnalyst(current);
  const answer = (keys: Cue[]) => {
    const replies = keys.filter((k) => other(k) && fresh(k));
    return replies.length ? oldest(played, replies) : undefined;
  };
  const call = (
    cue: Cue,
    title: string,
    detail = current.detail,
    focus = current.focus,
    priority = 0,
  ): Call => ({
    cue,
    text: commentary[cue][2],
    title,
    detail,
    focus,
    priority,
    tick: g.tick,
  });
  return { fresh, answer, call };
}

// Stick to the same beat for a response. The pairs below are only used
// after the shorter calls about the current health, wave and defenders.
const siegePairs: [Cue, Cue][] = [
  ['towerSiege', 'workRead'],
  ['planAsk', 'planRead'],
  ['oneGoal', 'goalRead'],
  ['commitAsk', 'commitRead'],
  ['holdLine', 'lineRead'],
  ['feelIt', 'feelRead'],
  ['backDoor', 'damageRead'],
  ['tankAsk', 'tankRead'],
  ['canSee', 'seeRead'],
  ['stopAsk', 'stopRead'],
  ['secondCount', 'closerRead'],
  ['spaceAsk', 'spaceRead'],
  ['rightCall', 'rightRead'],
  ['roomAsk', 'roomRead'],
  ['toughEnd', 'toughRead'],
  ['watchEnd', 'watchRead'],
  ['fourWords', 'fourRead'],
  ['breakAsk', 'breakRead'],
  ['waveAfter', 'waveBack'],
  ['breath', 'breathRead'],
  ['anybody', 'anyRead'],
  ['fightOr', 'fightRead'],
  ['stillLive', 'liveRead'],
  ['holdStill', 'holdRead'],
];
const siegeReplies: Partial<Record<Cue, Cue[]>> = {
  coreBlue: ['oneJob', 'onlyHits'],
  coreRed: ['oneJob', 'onlyHits'],
  turnAsk: ['hitIt', 'turnOnly'],
  buyAsk: ['turnAway', 'moreTime'],
  inTime: ['longWalk', 'moreTime'],
  startAgain: ['againRead'],
  hitIt: ['stillOn', 'countHits'],
  oneJob: ['countHits', 'stillOn'],
  focusCall: ['nothingElse', 'onlyHits'],
  coreHold: ['notYet', 'moreTime'],
  countHits: ['chip', 'barWatch'],
  canHold: ['seconds', 'moreTime'],
  nexusTwo: ['turnAway', 'moreTime'],
  backAtIt: ['barWatch', 'onlyHits'],
  halfCore: ['finishHits', 'moreTime'],
  lastQuarter: ['nextHit', 'finishHits'],
  minionsHere: ['timeWave'],
  waveSpot: ['minionsHere'],
  defendRed: ['seconds', 'moreTime'],
  defendBlue: ['seconds', 'moreTime'],
};
for (const [lead, reply] of siegePairs) siegeReplies[lead] = [reply];

// Re-check the wave, respawns and health at every turn, including the reply.
export function nexusCall(
  g: Game,
  current: Call,
  played: History,
  core: Unit,
  lastPush?: number,
): Call {
  const { fresh, answer, call } = turn(g, current, played);
  const fraction = core.hp / core.max;
  const defending = g.heroes.filter((h) => h.team === core.team);
  const defenders = defending.some((h) => h.alive && near(h, core, 1400));
  const returning = defending
    .filter((h) => !h.alive && h.respawn > 0 && h.respawn <= 8 * HZ)
    .sort((a, b) => a.respawn - b.respawn)[0];
  const wave = g.units.some(
    (m) => m.kind === 'minion' && m.team !== core.team && m.alive && near(m, core, 900),
  );
  const continuing =
    current.focus === core && current.title === 'Base defense' && current.priority > 0;
  const side = byTeam(core.team, 'defendBlue', 'defendRed');
  const attack = byTeam(1 - core.team, 'coreBlue', 'coreRed');
  const choices: Cue[] = [];
  if (!continuing) {
    if (lastPush !== undefined && g.tick - lastPush > 5 * HZ)
      choices.push('backAtIt', 'startAgain');
    choices.push(attack, 'core');
  }
  if (fraction <= 0.25)
    choices.push('lastQuarter', 'nextHit', 'nexusThree', 'littleLeft', 'finishHits');
  else if (fraction <= 0.5) choices.push('halfCore', 'nexusOne', 'downWire', 'finishHits');
  if (returning) choices.push('returnAsk', 'inTime', 'backSoon');
  if (wave) choices.push('minionsHere', 'waveSpot', 'timeWave');
  if (defenders) choices.push('turnAsk', 'onlyHits', 'buyAsk', 'turnAway');
  choices.push(
    'focusCall',
    'barWatch',
    'stillOn',
    'chip',
    'countHits',
    'oneJob',
    'nothingElse',
    'core',
    'moreTime',
    'nexusTwo',
    'seconds',
    'canHold',
    side,
    'over',
    'coreHold',
    'notYet',
    attack,
  );
  // Space out questions, including ones that would otherwise be repeated
  // with slightly different wording. Save reactions for their matching setup.
  const asked = [...played].some(
    ([k, when]) => g.tick - when < 6 * HZ && commentary[k][2].endsWith('?'),
  );
  const options = choices.filter((k) => !asked || !commentary[k][2].endsWith('?'));
  for (const [lead, reply] of siegePairs)
    if (fresh(reply) && (!asked || !commentary[lead][2].endsWith('?'))) options.push(lead);
  let replies = siegeReplies[current.cue] ?? [];
  if (current.cue === 'returnAsk') replies = returning ? ['backSoon', 'moreTime'] : ['moreTime'];
  if (current.cue === 'buyAsk' && wave) replies = ['timeWave', ...replies];
  if (!wave && (current.cue === 'minionsHere' || current.cue === 'waveSpot')) replies = [];
  const follow = continuing ? answer(replies) : undefined;
  const cue =
    follow ??
    (continuing ? answer(options) : undefined) ??
    options.find(fresh) ??
    oldest(
      played,
      choices.filter((k) => k !== current.cue),
    );
  let detail = `${teamNames[core.team]} Nexus · ${Math.ceil(100 * fraction)}%`;
  if (returning && (cue === 'returnAsk' || cue === 'backSoon' || cue === 'inTime'))
    detail += ` · ${returning.name} in ${Math.ceil(returning.respawn / HZ)}s`;
  return call(cue, 'Base defense', detail, core, 1);
}

// A question belongs to one play. If the play ends, let the next live
// event speak instead of reading the second half of an old conversation.
export function handoff(g: Game, current: Call, played: History): Call | undefined {
  if (g.tick - current.tick > (secondsFor(current) + 2.5) * HZ) return;
  const { cue, title, focus } = current;
  const { fresh, answer, call } = turn(g, current, played);
  if (
    title === 'Base defense' &&
    current.priority > 0 &&
    g.cores.some((c) => c === focus && g.tick - c.lastHit >= 2 * HZ)
  ) {
    const relieved = answer(['relief', 'savedTime']);
    if (relieved) return call(relieved, 'Defense holds', '', focus);
  }
  const follow = (takes: Cue[]) => {
    const take = answer(takes);
    return take && call(take, analyst(take) ? 'Analysis' : 'On the map');
  };
  // Ask about a purchase after the amount is spoken. Keep the question
  // separate so the live stat reader doesn't replace it with another number.
  if (title === 'Unspent gold' || cue === 'shopAsk') {
    const buyer = g.heroes.find((h) => h === focus && h.alive && h.gold >= 1100);
    if (!buyer) return;
    if (cue === 'shopAsk') return follow(['buyNow', 'moneyHeld']);
    if (current.speech && answer(['shopAsk']) && (fresh('buyNow') || fresh('moneyHeld')))
      return call('shopAsk', 'On the map', who(buyer));
  }
  switch (cue) {
    case 'goldAsk':
      return follow(['buyEdge', 'itemSpike']);
    case 'closeAsk':
      return follow(['tightRead', 'tightGame']);
    case 'firstAsk':
      return follow(['firstAnswer', 'earlyPush']);
    case 'throughMid':
      return follow(['whyMid', 'midRead']);
    case 'botLook':
    case 'topLook':
      return follow(['whySide', 'sideWatch']);
    case 'convert':
    case 'towerAsk': {
      const tower = g.towers.find((t) => t.alive && t.tier < 4 && g.tick - t.lastHit < 3 * HZ);
      if (!tower) return;
      const lane = tower.lane;
      const withWave = g.units.some(
        (u) => u.kind === 'minion' && u.alive && u.team !== tower.team && near(u, tower, 900),
      );
      const take =
        lane === 1 ? 'throughMid' : withWave ? (lane === 0 ? 'topLook' : 'botLook') : undefined;
      if (take && fresh(take))
        return call(take, 'Siege', teamNames[tower.team] + ' · ' + tower.idLabel, tower);
      return;
    }
    case 'moneyBlue':
    case 'moneyRed':
    case 'oddBlue':
    case 'oddRed':
      if (fresh('goldAsk') && (fresh('buyEdge') || fresh('itemSpike')) && played.has('convert'))
        return call('goldAsk', 'On the map', '');
      return follow(['convert', 'catchup']);
    case 'closeGame':
    case 'stillEven':
    case 'close':
      return follow(['closeAsk', 'tightRead']);
    case 'traded':
    case 'tradedBlue':
    case 'tradedRed':
    case 'newTrade':
      return follow(['answerRead', 'tradedRead', 'swingNow']);
  }

  const nearby = g.heroes.filter((h) => h.alive && near(h, focus, 1450));
  const blue = nearby.filter((h) => h.team === 0);
  const red = nearby.filter((h) => h.team === 1);
  if (
    !blue.length ||
    !red.length ||
    !blue.some((a) =>
      red.some((b) => g.tick - Math.max(a.damageLog[b.id], b.damageLog[a.id]) < 2 * HZ),
    )
  )
    return;
  const duel = nearby.length === 2;
  const delta = health(blue[0]) - health(red[0]);
  const edge = Math.abs(delta) < 0.1 ? 'tradeEqual' : delta > 0 ? 'tradeBlue' : 'tradeRed';
  const ready = nearby.some((h) => h.ranks[3] && h.canCast(3, g.tick));
  const bothDown = duel && nearby.every((h) => h.cooldowns[3] > 0);
  const numbers =
    blue.length > red.length ? 'blueHere' : red.length > blue.length ? 'redHere' : 'callEven';
  let replies: Cue[] = [];
  switch (cue) {
    case 'tradeAsk':
    case 'twoSide':
    case 'backForth':
      replies = duel
        ? [edge, 'stayShort', 'still', ...(Math.abs(delta) >= 0.1 ? ['smallEdge' as const] : [])]
        : ['countHere', 'numbersRead'];
      break;
    case 'tradeDamage':
      if (duel) replies = [Math.abs(delta) < 0.1 ? 'callEven' : delta > 0 ? 'blueRead' : 'redRead'];
      break;
    case 'tradeEqual':
    case 'goBack':
      replies = ['callMore', 'noBreak'];
      break;
    case 'tradeBlue':
    case 'tradeRed':
      if (!duel) replies = ['joinIn'];
      break;
    case 'noBreak':
      replies = ['stillEvenFight', 'yesAgain'];
      break;
    case 'dangerAsk':
      replies = nearby.some((h) => health(h) < 0.12)
        ? ['yesChase', 'goCareful']
        : ['goCareful', 'risk'];
      break;
    case 'spellCheck':
      replies = ready || bothDown ? ['lookSpell', 'holdSpell'] : ['holdSpell'];
      break;
    case 'lookSpell':
    case 'ready':
      if (ready) replies = ['ultYes'];
      else if (bothDown) replies = ['ultNo'];
      break;
    case 'countHere':
    case 'numbersRead':
      replies = [numbers];
      break;
    case 'fullFight':
    case 'many':
    case 'crowdAsk':
    case 'swarm':
      replies =
        current.intensity === 3
          ? ['seeAll', 'countHere', 'frontRead']
          : ['countHere', 'frontRead', 'spaceTeam'];
      break;
    case 'blueHere':
    case 'redHere':
    case 'joinIn':
      replies = ['helpHere', 'numbersRead'];
      break;
    case 'stun':
    case 'root':
    case 'charm':
    case 'foundOne':
      replies = ['catchOut', 'ccRead'];
      break;
    case 'lockedIn':
      replies = ['stillEvenFight', 'holdSpell'];
      break;
    case 'more':
      replies = ['pace', 'doesnt'];
      break;
    case 'swingAsk':
      replies = ['swingRead'];
      break;
    case 'tradeKeep':
      replies = ['tradeRead', 'pace'];
      break;
    case 'splitAsk':
      replies = ['splitRead'];
      break;
    case 'sameTarget':
      replies = ['sameRead', 'frontRead'];
      break;
    case 'whoReady':
      replies = ['whoRead', 'holdSpell'];
      break;
    case 'lookNext':
      replies = ['nextMove'];
      break;
    case 'stayShort':
      replies = ['hitAgainAsk'];
      break;
    case 'hitAgainAsk':
      replies = ['tradeCost'];
      break;
    case 'callMore':
      replies = ['yesAgain', 'tradeRead'];
      break;
    case 'yesAgain':
      replies = ['flipReply'];
      break;
    case 'flipReply':
      replies = ['flipYes'];
      break;
    case 'dodged':
    case 'uTurn':
      replies = ['pace', 'doesnt'];
      break;
  }
  // Set up a conversation only if the other voice still has a relevant answer.
  let take = answer(replies);
  if (!take && title === 'Skirmish' && !analyst(cue)) {
    const prompts: Cue[] = [];
    if (duel && (fresh(edge) || fresh('stayShort'))) prompts.push('tradeAsk');
    if (!duel && (fresh('countHere') || fresh('frontRead'))) prompts.push('crowdAsk');
    if (!duel && (fresh('sameRead') || fresh('frontRead'))) prompts.push('sameTarget');
    if ((ready || bothDown) && fresh('lookSpell')) prompts.push('spellCheck');
    if (fresh('swingRead')) prompts.push('swingAsk');
    if (fresh('splitRead')) prompts.push('splitAsk');
    if (fresh('whoRead')) prompts.push('whoReady');
    if (fresh('nextMove')) prompts.push('lookNext');
    if (duel && fresh('still')) prompts.push('twoSide');
    const remaining = prompts.filter(fresh);
    if (
      remaining.length &&
      ![...played].some(
        ([line, tick]) => g.tick - tick < 10 * HZ && commentary[line][2].endsWith('?'),
      )
    )
      take = oldest(played, remaining);
  }
  if (!take) return;
  const detail = duel
    ? matchup(blue[0], red[0]) + location(focus)
    : `Nearby · Blue ${blue.length} to Red ${red.length}`;
  return call(take, analyst(take) ? 'Analysis' : 'Live fight', detail, focus, 1);
}
