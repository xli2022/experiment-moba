import { HZ } from '../game/commands';
import { type Game, type Unit, PLATING_END_TICK, shutdown } from '../game/game';
import { heroes, type HeroId } from '../game/heroes';
import { CAMP_SPAWN_TICK, DRAGON_PIT, SCUTTLE_SPAWN_TICK } from '../game/jungle';
import {
  bases,
  brushAt,
  laneNames,
  lanes,
  near,
  segmentHits,
  teamNames,
  type Point,
} from '../game/map';
import { commentary, recording, type Cue } from './commentaryBank';
import { isAnalyst, secondsFor, type Report } from './spoken';
import type { Call } from './narration';

// Hold back familiar setups and explanations much longer than urgent calls.
export const reuseTicks = 30 * 60 * HZ;
export const reactionTicks = 5 * 60 * HZ;

// When the local choices run low, keep rotating through the oldest takes
// instead of cycling between the two most relevant ones.
function freshness(age: number) {
  if (age === Infinity) return 42;
  if (age < reactionTicks) return -260 + 80 * (age / reactionTicks);
  if (age < reuseTicks) return -100 + 40 * (age / reuseTicks);
  return Math.min((age - reuseTicks) / (60 * HZ), 20);
}

export const hero = (u: Unit) => heroes[u.hero].name;
export const who = (u: Unit) => `${teamNames[u.team]}’s ${hero(u)}`;
export const matchup = (u: Unit, v: Unit) => `${who(u)} vs. ${who(v)}`;
export const health = (u: Unit) => (u.hp + u.totalShield) / u.max;
export const byTeam = (team: number, blue: Cue, red: Cue) => (team === 0 ? blue : red);

// Bottom lane has two opponents. Compare like roles even when picks differ.
export function laneOpponent(h: Unit, roster: Unit[]) {
  return roster.find(
    (v) => v.team !== h.team && v.lane === h.lane && heroes[v.hero].kit === heroes[h.hero].kit,
  );
}

export function laneAt(p: Point) {
  return lanes.findIndex((path) =>
    path.some((end, i) => i > 0 && segmentHits(path[i - 1], end, p, 800)),
  );
}

export function location(p: Point) {
  const base = bases.findIndex((b) => near(p, b, 1800));
  if (base !== -1) return ` in ${teamNames[base]}’s base`;
  const lane = laneAt(p);
  return lane < 0 ? '' : ` in ${laneNames[lane].toLowerCase()} lane`;
}

const heroView: Record<HeroId, Cue> = {
  fee: 'feeView',
  lancelot: 'lanceView',
  azura: 'azuraView',
  masamune: 'masaView',
  efrigid: 'iceView',
  connie: 'connieView',
  leif: 'leifView',
  yan: 'yanView',
  hogan: 'hoganView',
  bolton: 'boltonView',
};
const heroRead: Record<HeroId, Cue[]> = {
  fee: ['feeSpace', 'feeSlow'],
  lancelot: ['knight', 'sustain', 'spin'],
  azura: ['azuraHelp', 'azuraE'],
  masamune: ['shadow', 'smoke'],
  efrigid: ['ice', 'iceLane'],
  connie: ['connieTip', 'connieRead'],
  leif: ['leifTip', 'leifRead'],
  yan: ['yanTip', 'yanRead'],
  hogan: ['hoganTip', 'hoganRead'],
  bolton: ['boltonTip', 'boltonRead'],
};
const laneCalls: Cue[][] = [
  ['swapTop', 'eyesTop', 'topNow', 'waveSide', 'side', 'topLong'],
  ['swapMid', 'eyesMid', 'midFocus', 'shortMid', 'pushMid', 'middle', 'midRead'],
  ['swapBot', 'eyesBot', 'botNow', 'waveSide', 'duoWatch'],
];
const replies: Partial<Record<Cue, Cue[]>> = {
  top: ['topAnswer'],
  topMirror: ['topRead'],
  sustain: ['noMana'],
  wave: ['firstLane', 'waveStart'],
  clash: ['minionWatch', 'firstMove'],
  jungle: ['route', 'campsRead'],
  firstBlue: ['firstGold', 'firstLife', 'firstPlan'],
  firstRed: ['firstGold', 'firstLife', 'firstPlan'],
  traded: ['tradedRead', 'answerRead'],
  tradeEven: ['tradedRead', 'answerRead'],
  revengeRead: ['pick'],
  cannon: ['cannonRead'],
  banking: ['moneyHeld', 'itemSpike'],
  recall: ['recalling', 'gone', 'recallRead'],
  recallBlue: ['recalling', 'gone', 'recallRead'],
  recallRed: ['recalling', 'gone', 'recallRead'],
  towerFirst: ['access', 'turretLost'],
  towerBase: ['uncovered'],
  exposed: ['endAsk', 'baseCare'],
  noTurrets: ['endAsk', 'baseCare'],
  plate: ['lanePlate', 'towerCost'],
  plateAgain: ['lanePlate', 'towerCost'],
  herald: ['heraldRead'],
  drakeBlue: ['drakeRead', 'dragonStack'],
  drakeRed: ['drakeRead', 'dragonStack'],
  soulPoint: ['drakePoint'],
  baronBlue: ['baronRead'],
  baronRed: ['baronRead'],
  dragonSoon: ['dragonSetup', 'nextPit'],
  root: ['ccRead'],
  stun: ['ccRead'],
  charm: ['ccRead'],
  focusFee: ['feeSpace'],
  hunter: ['feeSlow', 'slow'],
  shroud: ['smoke'],
  claw: ['ice'],
  iceShard: ['iceLane'],
  shieldAzura: ['azuraHelp'],
  waveCast: ['azuraE'],
  leifQ: ['leifTip'],
  leifUlt: ['leifRead'],
  yanQ: ['yanTip'],
  yanUlt: ['yanRead'],
  hoganQ: ['hoganTip'],
  boltonE: ['boltonRead'],
  boltonUlt: ['boltonTip'],
  ultimate: ['cooldown', 'afterUlt'],
  arrow: ['cooldown'],
  cooling: ['cooldown', 'afterUlt'],
  readyUlt: ['available'],
  dive: ['answerTower', 'towerTank'],
  dives: ['towerTank', 'answerTower'],
  cropDiff: ['closeFarm', 'cant'],
  blueLane: ['cant', 'closeFarm'],
  redLane: ['cant', 'closeFarm'],
  earlyPush: ['step'],
  pitBlue: ['pitCost', 'guard'],
  pitRed: ['pitCost', 'guard'],
  eyesBlue: ['askBlue'],
  eyesRed: ['askRed'],
  mapLook: ['spread', 'plan'],
};

// Pick a second thought from the same play, or set up the next story on
// the map. Recompute at the handoff so the analyst never reads a backlog.
export function coverage(
  g: Game,
  current: Call,
  played: ReadonlyMap<Cue, number>,
  canCut: boolean,
): Call {
  const { tick } = g;
  const { cue, focus, title, detail } = current;
  const host = !isAnalyst(current);
  let best: Call | undefined;
  let score = -Infinity;
  function consider(
    rank: number,
    label: string,
    subject: Point,
    info: string,
    takes: Cue[],
    report?: Report,
  ) {
    const same = near(subject, focus, 1500);
    if (!same && !canCut && rank < 90 && tick >= 53 * HZ) return;
    const continuing =
      title === label && !['Skirmish', 'At the pit', 'Siege', 'Base defense'].includes(label);
    for (const take of takes) {
      if (take === cue) continue;
      const age = tick - (played.get(take) ?? -Infinity);
      const answering = host === (recording(take) === 'analyst');
      // A new topic beats an echo. Prefer a handoff, especially when the
      // second voice can respond directly to the question on screen.
      const value =
        rank + freshness(age) + (answering ? 14 : 0) + (same ? 6 : 0) - (continuing ? 26 : 0);
      if (value <= score) continue;
      score = value;
      best = {
        cue: take,
        title: label,
        detail: info,
        report,
        focus: subject,
        tick,
        priority: 0,
        text: commentary[take][2],
      };
    }
  }
  const respond = (takes: Cue[], rank = 80) => consider(rank, 'Analysis', focus, detail, takes);
  const laner = (side: number, lane: number) =>
    g.heroes.find((h) => h.team === side && h.lane === lane)!;
  const about = (h: Unit) => who(h) + location(h);
  const reply = replies[cue];
  if (reply && tick - current.tick <= (secondsFor(current) + 2.5) * HZ) respond(reply, 97);
  if (tick < 53 * HZ) {
    const duo = (team: number) => g.heroes.filter((h) => h.team === team && h.lane === 2);
    const bottom = duo(0);
    const mid = laner(0, 1),
      top = laner(0, 0);
    // The shield call names both partners. Use a solo tip for a mixed duo.
    const support = bottom.find((h) => heroes[h.hero].kit === 'support') ?? bottom[0];
    const bottomTip: Cue =
      support.hero === 'azura' && bottom.some((h) => h.hero === 'fee')
        ? 'support'
        : heroRead[support.hero][0];
    const midTip = heroRead[mid.hero][1];
    const carryFirst = heroes[bottom[0].hero].kit === 'archer';
    if (cue === 'bottom') respond([bottomTip, 'pairRace'], 97);
    if (cue === 'duo') respond(['pair', bottomTip, 'pairRace'], 97);
    if (cue === 'mid' || cue === 'midMirror') respond([midTip, 'midRead'], 97);
    // Only one caster asks the question about control of bottom lane.
    if (cue === 'intro' && tick < 7 * HZ)
      consider(97, 'Analysis', support, '', [carryFirst ? 'welcome' : 'opener']);
    if (tick >= 7 * HZ && tick < 14 * HZ && !played.has('bottom') && !played.has('duo'))
      consider(
        107,
        'Bottom lane',
        support,
        `Blue · ${bottom.map(hero).join(' and ')} vs. Red · ${duo(1).map(hero).join(' and ')}`,
        carryFirst ? ['bottom'] : ['duo'],
      );
    if (tick >= 15 * HZ && tick < 23 * HZ && !played.has('top') && !played.has('topMirror'))
      consider(
        107,
        'Top lane',
        top,
        matchup(top, laner(1, 0)),
        top.hero === laner(1, 0).hero && top.id < mid.id ? ['topMirror'] : ['top'],
      );
    if (tick >= 36 * HZ && !played.has('mid') && !played.has('midMirror'))
      consider(
        107,
        'Mid lane',
        mid,
        matchup(mid, laner(1, 1)),
        mid.hero === laner(1, 1).hero && laner(1, 1).id < laner(1, 0).id ? ['midMirror'] : ['mid'],
      );
    if (tick < 15 * HZ)
      consider(55, 'Analysis', support, '', ['pair', bottomTip, 'pairRace', 'opener']);
    else if (tick < 30 * HZ)
      consider(
        60,
        'Analysis',
        top,
        matchup(top, laner(1, 0)),
        top.hero === 'lancelot'
          ? ['sustain', 'topAnswer', 'knight', 'topLong']
          : [heroRead[top.hero][0], 'topAnswer', 'topLong', 'side'],
      );
    else
      consider(60, 'Analysis', mid, matchup(mid, laner(1, 1)), [
        'firstLane',
        'midRead',
        'waveStart',
        midTip,
        'experience',
        'firstMove',
        'earlyPush',
      ]);
    return best!;
  }
  if (tick < CAMP_SPAWN_TICK - 4 * HZ)
    consider(51, 'Jungle', laner(0, 3), 'First camps · 1:30', ['earlyCamps']);
  if (tick > 135 * HZ && tick < SCUTTLE_SPAWN_TICK - 5 * HZ)
    consider(
      32,
      'River',
      g.camps.find((c) => c.type === 'scuttle')!,
      'Scuttle crab · 3:30',
      ['riverSoon'],
    );
  if (tick > SCUTTLE_SPAWN_TICK && tick < 290 * HZ)
    consider(35, 'Dragon watch', DRAGON_PIT, 'First drake · 5:00', ['dragonPrep']);

  const alive = g.heroes.filter((h) => h.alive);
  const nearby = alive.filter((h) => near(h, focus, 1450));
  const target = nearby.find((h) => nearby.some((v) => tick - h.damageLog[v.id] < 2 * HZ));
  const attacker = target && nearby.find((v) => tick - target.damageLog[v.id] < 2 * HZ);
  if (target && attacker) {
    const exchange = (takes: Cue[], rank: number) =>
      consider(rank, 'Skirmish', target, matchup(attacker, target) + location(target), takes);
    const danger = nearby.find((h) => health(h) < 0.27 && tick - h.lastHeroHit < 3 * HZ);
    if (danger && title !== 'In danger')
      consider(105, 'In danger', danger, about(danger), [
        'finishNow',
        'dangerEscape',
        'low',
        'lowAgain',
        byTeam(danger.team, 'lowBlue', 'lowRed'),
        'checkLife',
        'soLow',
        'haveToGo',
        'caughtLow',
        'wait',
      ]);
    // Short reactions keep pace with the action. Leave the longer
    // explanations for when the fight has eased.
    if (current.intensity === 3 && nearby.length >= 4)
      exchange(['growing', 'fullFight', 'joinBattle', 'brawl', 'theyGo', 'damage'], 99);
    if (nearby.length >= 4)
      exchange(
        [
          'many',
          'crowdAsk',
          'lockedIn',
          'brawl',
          'teamfight',
          'swarm',
          'allIn',
          'damage',
          'spaceTeam',
          'numbersRead',
          'team',
          'targetChoice',
          'sameTarget',
          'peel',
        ],
        88,
      );
    exchange(
      [
        'backForth',
        'tradeKeep',
        'swingAsk',
        'noBreak',
        'lockedIn',
        'splitAsk',
        'spellCheck',
        'whoReady',
        'lookNext',
        'dodged',
        'uTurn',
        'more',
        'swing',
        'stand',
        'twoSide',
        'test',
        'exchange',
        'wait',
        'tradeDamage',
        'ready',
        'goBack',
        'tradeRoom',
      ],
      68,
    );
  }
  if (title === 'Trade') respond(['tradedRead', 'answerRead']);
  if (title === 'Rematch') respond(['revengeRead']);
  if (
    title === 'Multi-kill' &&
    ['double', 'doubleAgain', 'doubleBlue', 'doubleRed', 'doublePlay'].includes(cue)
  )
    respond(['twoDown']);
  if (title === 'Kill streak') respond(['streakRead', 'target', 'targetTwo']);
  if (title === 'Turret down') respond(['turretLost', 'laneFix', 'uncovered', 'sideWatch']);
  if (title === 'Inhibitor down') respond(['superRead', 'inhibRead', 'baseDoor']);
  if (title === 'Escape')
    respond(['stillUp', 'freeFast', 'breathe', 'escapeRead', 'closeOne', 'savedRead', 'margins']);
  if (title === 'Turnaround') respond(['turning', 'swingNow', 'closeOne', 'margins', 'risk']);
  if (title === 'Ultimate') respond(['cooldown', 'afterUlt', 'bait']);
  if (title === 'Tower dive') respond(['answerTower', 'towerTank']);
  if (title === 'Crowd control') respond(['ccRead', 'slow', 'burst', 'follow']);
  if (title === 'Skirmish' || title === 'Ability')
    respond([
      'tradeDamage',
      'returnRead',
      'enemyHeal',
      'goBack',
      'tradeRoom',
      'still',
      'risk',
      'range',
      'bait',
      'resource',
    ]);
  if (title === 'Objective') respond(['resetPit', 'riverPressure']);
  if ((cue === 'drakeBlue' || cue === 'drakeRed') && g.drakes[0] + g.drakes[1] === 1)
    respond(['firstDrake'], 99);
  if (title === 'Score check' && cue !== 'equal' && cue !== 'tied')
    respond(['convert', 'lastRound', 'catchup']);
  if (title === 'Gold lead')
    respond(
      ['close', 'stillEven', 'evenEarly'].includes(cue)
        ? ['tightGame', 'closeGame']
        : ['convert', 'catchup', 'lastRound'],
    );
  if (title === 'Level lead') respond(['levelRead']);
  if (title === 'Farm check') respond(['closeFarm', 'goldCs']);
  if (
    title === 'Takedown' ||
    title === 'Multi-kill' ||
    title === 'Rematch' ||
    title === 'Shutdown' ||
    title === 'Ace'
  ) {
    const aftermath: Cue[] = [
      'pick2',
      'swingNow',
      'balance',
      'tempo',
      'shift',
      'value',
      'caught',
      'spent',
    ];
    if (alive.length < 10) aftermath.push('pick', 'timeLoss', 'respawn');
    respond(aftermath, 65);
  }
  if (alive.length < 10) {
    const blue = alive.filter((h) => h.team === 0).length,
      red = alive.length - blue;
    const takes: Cue[] = ['lives', 'timers', 'pushNow', 'lateNumbers', 'timeLoss', 'respawn'];
    const numbers = `Heroes alive · Blue ${blue} to Red ${red}`;
    if (blue !== red) takes.unshift(byTeam(blue > red ? 0 : 1, 'blueChance', 'redChance'));
    if (blue === 1)
      consider(
        33,
        'Respawns',
        alive.find((h) => h.team === 0)!,
        numbers,
        ['aliveBlue'],
      );
    if (red === 1)
      consider(
        33,
        'Respawns',
        alive.find((h) => h.team === 1)!,
        numbers,
        ['aliveRed'],
      );
    if (g.heroes.some((h) => h.respawn > 20 * HZ)) takes.push('late');
    consider(32, 'Respawns', focus, numbers, takes);
  }
  if (g.soulTeam === -1 && g.drakes.includes(3))
    consider(24, 'Dragon watch', DRAGON_PIT, `${teamNames[g.drakes.indexOf(3)]} · 3 drakes`, [
      'dragonStack',
      'drakePoint',
    ]);
  for (const camp of g.camps) {
    if (camp.stage === 'standard') continue;
    const monster = g.get(camp.aliveIds[0]);
    if (monster?.alive && tick - monster.lastHit < 3 * HZ) {
      const contested =
        alive.some((h) => h.team === 0 && near(h, monster, 1100)) &&
        alive.some((h) => h.team === 1 && near(h, monster, 1100));
      const talk: Cue[] = contested
        ? ['bothTeams', 'turn', 'smite', 'contest', 'riverTrap']
        : ['pitCost', 'guard', 'secure', 'pit', 'bigger'];
      if (monster.hp < monster.max * 0.2) talk.unshift('pitClose', 'last');
      else if (monster.hp < monster.max * 0.5) talk.unshift('pitHalf');
      if (camp.stage === 'drake') talk.push('drag', 'jungleDrake');
      if (camp.stage === 'baron') talk.push('baronRisk', 'baronStart');
      consider(69, 'At the pit', monster, monster.idLabel, talk);
    } else if (camp.stage === 'drake' && camp.respawnAt > tick && camp.respawnAt - tick < 60 * HZ) {
      consider(34, 'Dragon watch', camp, `Drake in ${Math.ceil((camp.respawnAt - tick) / HZ)}s`, [
        'nextPit',
        'dragonSetup',
        'dragonAnswer',
        'jungleDrake',
        'pitView',
        'riverPressure',
      ]);
    }
  }

  const siege = g.towers.filter((t) => t.alive && tick - t.lastHit < 3 * HZ);
  for (const t of siege) {
    const calls: Cue[] = [
      'towerHit',
      'towerAsk',
      'towerSiege',
      'towerPush',
      'keepWave',
      'clearNow',
      'zone',
      'safety',
      'life',
      'siegeSlow',
    ];
    if (t.tier === 1 && t.plates > 0 && tick < PLATING_END_TICK)
      calls.push('towerCost', 'lanePlate');
    if (t.tier === 4) calls.unshift('baseTower', 'over', 'baseCare');
    else calls.push((['downTop', 'downMid', 'downBot'] as const)[t.lane]);
    if (t.hp < t.max * 0.4) calls.unshift('towerRisk', byTeam(t.team, 'defendBlue', 'defendRed'));
    if (siege.some((u) => u.team === t.team && u.lane !== t.lane)) calls.unshift('sides');
    if (g.units.some((u) => u.alive && u.kind === 'minion' && u.team !== t.team && near(u, t, 850)))
      calls.push('towerWave', byTeam(1 - t.team, 'laneBlue', 'laneRed'));
    consider(
      t.tier >= 3 ? 59 : 44,
      'Siege',
      t,
      `${teamNames[t.team]} · ${t.idLabel} · ${Math.ceil((100 * t.hp) / t.max)}%`,
      calls,
    );
  }
  for (const core of g.cores) {
    const invading = alive.find((h) => h.team !== core.team && near(h, core, 1600));
    const exposed = !g.locked(core);
    if (!invading) continue;
    const base: Cue[] = [
      'baseHeavy',
      'baseCare',
      'holdAgain',
      'defend',
      'over',
      'baseTrade',
      'holdOn',
      byTeam(core.team, 'defendBlue', 'defendRed'),
      byTeam(invading.team, 'baseBlue', 'baseRed'),
      'door',
    ];
    if (exposed) base.unshift('exposedNow', 'fastEnd', 'endAsk');
    consider(66, 'Base defense', core, `${teamNames[core.team]} base`, base);
  }
  for (const i of g.inhibitors) {
    if (!i.alive)
      consider(29, 'Open lane', i, `${teamNames[i.team]} · ${laneNames[i.lane]}`, [
        'baseDoor',
        'inhibRead',
        'superRead',
        'smashed',
      ]);
    else if (!g.locked(i) && tick - i.lastHit < 3 * HZ)
      consider(63, 'Siege', i, `${teamNames[i.team]} · ${laneNames[i.lane]}`, [
        'inhibHit',
        'inhibOpen',
        'baseCare',
      ]);
  }
  for (const h of alive) {
    const info = about(h);
    const match = near(h, focus, 1450);
    const opponent = laneOpponent(h, alive);
    const rival =
      opponent && near(opponent, h, 1550)
        ? opponent
        : alive.find((v) => v.team !== h.team && v.lane === h.lane && near(v, h, 1550));
    if (brushAt(h) !== -1) consider(46, 'Brush', h, info, ['brush', 'bushRisk']);
    if (h.recall)
      consider(48, 'Recall', h, info, [
        byTeam(h.team, 'recallBlue', 'recallRed'),
        'recall',
        'recalling',
        'gone',
        'recallRead',
      ]);
    if (h.inBase) {
      if (match)
        consider(49, 'Reset', h, who(h), ['fountain', 'itemSpike', 'resetNow', 'firstReset']);
      continue;
    }
    if (h.gold >= 1100)
      consider(33, 'Unspent gold', h, `${who(h)} · ${h.gold} gold`, [
        'banking',
        'moneyHeld',
        'itemSpike',
      ]);
    if (h.resourceMax > 0 && heroes[h.hero].resource === 'mana' && h.mana < h.resourceMax * 0.2)
      consider(42, 'Low mana', h, info, ['noManaLeft']);
    if (hpLow(h) && !target && title !== 'Low health')
      consider(39, 'Low health', h, info, [
        'missing',
        'escapeOr',
        'risk',
        'force',
        'noFight',
        'enemyHeal',
      ]);
    if (h.spree >= 3)
      consider(30, 'Bounty watch', h, `${who(h)} · +${shutdown(h.spree)} gold`, [
        'target',
        'targetTwo',
        'streakRead',
      ]);
    if (h.ranks[3] && h.canCast(3, tick)) {
      const options: Cue[] = ['readyUlt', 'available'];
      if (h.hero === 'fee') options.unshift('archerR');
      if (h.hero === 'efrigid') options.unshift('iceUlt');
      consider(27, 'Ultimate ready', h, `${who(h)} · ${heroes[h.hero].skills[3].name}`, options);
    }
    if (h.cooldowns[3] > 15 * HZ)
      consider(24, 'Cooldown', h, `${who(h)} · ${heroes[h.hero].skills[3].name}`, [
        'cooling',
        'cooldown',
      ]);
    if (h.blueBuff > 0 || h.redBuff > 0)
      consider(23, 'Jungle buff', h, info, [h.redBuff > 0 ? 'redBuff' : 'blueBuff']);
    if (h.baronBuff > 0) consider(39, 'Baron', h, info, ['baronRead']);
    if (rival && h.level > rival.level) {
      const options: Cue[] = ['levelRead', 'levelWatch'];
      if (h.level === 2 && rival.level === 1) options.unshift('twoEdge');
      if (h.level - rival.level >= 2) options.unshift('difference');
      consider(
        28,
        'Level lead',
        h,
        `${matchup(h, rival)} · Lv ${h.level} vs. ${rival.level}`,
        options,
      );
    }
    consider(26, 'Player focus', h, info, [heroView[h.hero], ...heroRead[h.hero]]);
    if (h.lane === 3) {
      if (tick < CAMP_SPAWN_TICK) continue;
      const active = g.units.some(
        (u) => u.kind === 'monster' && u.alive && tick - u.damageLog[h.id] < HZ,
      );
      const options: Cue[] = [
        byTeam(h.team, 'junglerBlue', 'junglerRed'),
        'swapJungle',
        'jungleRoute',
        'route',
        'campRisk',
        'cross',
      ];
      if (laneAt(h) >= 0) options.unshift('punish');
      if (active) options.unshift('jungleBusy', 'fork', 'campsRead', 'clearRead', 'campSee');
      consider(
        active ? 31 : 19,
        'Jungle path',
        h,
        `${who(h)} · ${h.jungleCamps} ${h.jungleCamps === 1 ? 'camp' : 'camps'}`,
        options,
      );
      continue;
    }
    const lane = laneAt(h);
    if (lane < 0) continue;
    const name = `${laneNames[lane]} lane`;
    const minions = g.units.filter((m) => m.kind === 'minion' && m.alive && near(m, h, 1050));
    const enemy = minions.find((m) => m.team !== h.team);
    if (enemy) {
      const waves: Cue[] = [
        'firstAsk',
        'goldCs',
        'crop',
        'experience',
        'earlyPush',
        'step',
        'take',
        'freeze',
        'crash',
        'control',
        'waitOut',
        'wavePay',
        'mapWave',
        'rotations',
      ];
      if (minions.some((m) => m.troop === 'siege')) waves.unshift('cannon', 'cannonRead');
      if (minions.length >= 9)
        waves.unshift((['topLook', 'waveMid', 'botLook'] as const)[lane], 'stack');
      if (tick - enemy.lastHit < HZ)
        waves.unshift((['clearTop', 'clearMid', 'clearBot'] as const)[lane], 'farming');
      if (lane === 1 && minions.some((m) => m.team === h.team)) waves.push('waveMid');
      consider(22, 'Minion wave', h, info, waves);
    }
    if (rival && h.cs > rival.cs && lane === h.lane && rival === opponent) {
      const options: Cue[] = [
        byTeam(h.team, 'blueLane', 'redLane'),
        'closeFarm',
        'cropMore',
        'cant',
      ];
      if (h.cs - rival.cs >= 5) options.unshift('cropDiff');
      consider(25, 'Farm', h, `${who(h)} ${h.cs} to ${who(rival)} ${rival.cs}`, options, {
        kind: 'compare',
        other: rival,
      });
    }
    const options = laneCalls[lane].slice();
    if (rival) options.push('laneMoney', 'range', 'goBack', 'poke', 'path', 'space', 'noFight');
    consider(18, name, h, rival ? matchup(h, rival) : who(h), options);
  }
  for (const h of alive) {
    const looks: Cue[] = h.team === 0 ? ['eyesBlue', 'askBlue'] : ['eyesRed', 'askRed'];
    consider(1, 'Map check', h, '', looks);
  }
  const flow: Cue[] = [
    'mapLook',
    'lane',
    'plan',
    'answerWhere',
    'control',
    'grouping',
    'spread',
    'team',
    'lateThreat',
    'buyTime',
    'bait',
    'resource',
    'rotations',
    'resetNow',
    'mapWave',
    'shift',
    'fightWhere',
    'ready',
    'catchup',
  ];
  if (g.firstTurret) flow.push('lateFall', 'uncovered', 'sideWatch', 'lateDefend', 'baseTrade');
  if (alive.length === 10 && g.firstBlood) flow.push('rejoin');
  if (alive.length >= 5 && alive.every((h) => h.ranks[3] && h.canCast(3, tick)))
    flow.push('cooldownNext');
  consider(1, 'Map check', focus, '', flow);
  return best!;
}

function hpLow(u: Unit) {
  return health(u) < 0.36 && !u.recall;
}
