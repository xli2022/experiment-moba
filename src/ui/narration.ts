import { HZ } from '../game/commands';
import { FIRST_WAVE_TICK, Game, shutdown, type Unit } from '../game/game';
import { heroes, heroIds, type HeroId } from '../game/heroes';
import { CAMP_SPAWN_TICK, monsters, type MonsterKind } from '../game/jungle';
import { laneNames, teamNames, near, type Point } from '../game/map';
import { commentary, type Cue } from './commentaryBank';

import { LiveCalls, secondsFor, type Report, type Speech } from './spoken';
import { Storylines } from './storylines';
import { FightPacing, type Intensity } from './commentaryPacing';
import { handoff, nexusCall, oldest } from './dialogue';
import {
  coverage,
  reactionTicks,
  reuseTicks,
  who,
  matchup,
  laneAt,
  location,
  health,
  byTeam,
} from './coverage';
export { who };

export const kills = (g: Game, team: number) =>
  g.heroes.reduce((n, u) => n + (u.team === team ? u.kills : 0), 0);
const turret = (u: Unit) =>
  u.tier === 4
    ? u.idLabel
    : `${u.idLabel.toLowerCase()} in ${laneNames[u.lane].toLowerCase()} lane`;

// The roster has two heroes per role. Hold one pair fixed while choosing
// teammates so reversing Blue and Red doesn't count as a new matchup.
const roles = new Set(heroIds.map((id) => heroes[id].kit));
const pairs = Array.from(roles, (role) => heroIds.filter((id) => heroes[id].kit === role));
const matchups = Array.from({ length: 2 ** (pairs.length - 1) }, (_, i) => i);
let remaining: number[] = [];
let lastMatchup = -1;

export function observationGame(random = Math.random) {
  if (!remaining.length) remaining = matchups.slice();
  // Also avoid an immediate rematch across the boundary between cycles.
  const options = remaining.filter((mask) => mask !== lastMatchup);
  const mask = options[Math.floor(random() * options.length)];
  remaining.splice(remaining.indexOf(mask), 1);
  lastMatchup = mask;

  // Choose team colors and shuffle each side's spawn positions before the
  // first tick. The actual match still runs on deterministic, empty frames.
  const colors = random() < 0.5 ? [0, 1] : [1, 0];
  const seats = colors.flatMap((team) => {
    const side = pairs.map((pair, i) => {
      const pick = (mask >> i) & 1;
      const hero = pair[pick ^ team];
      return { hero, name: heroes[hero].name, bot: true };
    });
    for (let i = side.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [side[i], side[j]] = [side[j], side[i]];
    }
    return side;
  });
  return new Game(seats);
}

export interface Call {
  title: string;
  detail: string;
  cue: Cue;
  text: string;
  focus: Point;
  tick: number;
  priority: number;
  team?: number;
  intensity?: Intensity;
  interrupt?: boolean;
  report?: Report;
  speech?: Speech;
}

const warningHealth = 0.22;
const warningDetail = (h: Unit) => `${who(h)} · ${h.hp} HP${location(h)}`;

const routine = 0,
  fight = 1,
  danger = 2,
  takedown = 3,
  major = 4;

const heroCalls: Record<HeroId, [warning: Cue, finish: Cue, ultimate: Cue]> = {
  fee: ['lowFee', 'feeKill', 'arrow'],
  lancelot: ['lowLancelot', 'lancelotKill', 'justice'],
  azura: ['lowAzura', 'azuraKill', 'encore'],
  masamune: ['lowMasamune', 'masamuneKill', 'executionCast'],
  efrigid: ['lowEfrigid', 'efrigidKill', 'tomb'],
  connie: ['lowConnie', 'connieKill', 'connieUlt'],
  leif: ['lowLeif', 'leifKill', 'leifUlt'],
  yan: ['lowYan', 'yanKill', 'yanUlt'],
  hogan: ['lowHogan', 'hoganKill', 'hoganUlt'],
  bolton: ['lowBolton', 'boltonKill', 'boltonUlt'],
};

const abilities: Record<HeroId, (Cue | undefined)[]> = {
  fee: ['focusFee', 'hunter'],
  lancelot: [undefined, 'shieldKnight', 'spinCast'],
  efrigid: ['iceShard', 'iceRoot', 'claw'],
  masamune: ['knife', 'shroud'],
  azura: [undefined, 'shieldAzura', 'waveCast'],
  connie: ['connieQ', 'connieW', 'connieE'],
  leif: ['leifQ', 'leifW', 'leifE'],
  yan: ['yanQ', 'yanW', 'yanE'],
  hogan: ['hoganQ', 'hoganW', 'hoganE'],
  bolton: ['boltonQ', 'boltonW', 'boltonE'],
};
const inCombat: Record<HeroId, [Cue, Cue]> = {
  fee: ['feeAction', 'feeDanger'],
  lancelot: ['lanceAction', 'lanceDanger'],
  azura: ['azuraAction', 'azuraDanger'],
  masamune: ['masaAction', 'masaDanger'],
  efrigid: ['iceAction', 'iceDanger'],
  connie: ['connieAction', 'connieDanger'],
  leif: ['leifAction', 'leifDanger'],
  yan: ['yanAction', 'yanDanger'],
  hogan: ['hoganAction', 'hoganDanger'],
  bolton: ['boltonAction', 'boltonDanger'],
};

// Select the play from completed ticks. Resolve the spoken facts when
// it gets the microphone, after priority and interruption decisions.
export class Narrator {
  current: Call;
  private pending?: Call;
  private pacing: FightPacing;
  private last = new Map<string, number>();
  private played = new Map<Cue, number>();
  private lastCut = 0;
  private lastUpdate = 0;
  private finishSince?: number;
  private lastPush?: number;
  private lastKill = new Map<number, { tick: number; streak: number; chain: number }>();
  private stories: Storylines;
  private live = new LiveCalls();
  private previous?: { team: number; tick: number; where: Point };
  private goldLead = 0;
  private lastScore = '';
  private lastFarm = 0;
  private firstHits = true;
  private firstTower = true;

  constructor(
    private g: Game,
    random = Math.random,
  ) {
    this.pacing = new FightPacing(g, random);
    this.stories = new Storylines(g);
    this.current = this.pacing.present({
      title: 'Opening',
      detail: '',
      cue: 'intro',
      text: commentary.intro[2],
      focus: g.heroes.find((u) => u.team === 0 && u.lane === 1)!,
      tick: 0,
      priority: routine,
    });
  }

  get focus() {
    return this.current.focus;
  }

  // Choose the least recently heard applicable take. Only calls that actually
  // made it to air count toward repetition limits.
  private offer(
    title: string,
    choices: Cue | Cue[],
    detail: string,
    focus: Point,
    priority = routine,
    cooldown = 0,
    team?: number,
    report?: Report,
  ) {
    const tick = this.g.tick;
    if (
      this.pending &&
      (this.pending.priority > priority ||
        (this.pending.title === 'First blood' && priority <= major))
    )
      return;
    if (tick - (this.last.get(title) ?? -Infinity) < cooldown * HZ) return;
    const cue = typeof choices === 'string' ? choices : oldest(this.played, choices);
    // A basic ability has just one recording. Once heard, leave room for
    // the exchange it starts. Score and farm reports have changing numbers.
    if (title === 'Ability' && this.played.has(cue)) return;
    const dynamic = ['Score check', 'Farm check', 'Gold lead'].includes(title);
    const interval = priority === danger || dynamic ? reactionTicks : reuseTicks;
    if (priority < takedown && tick - (this.played.get(cue) ?? -Infinity) < interval) return;
    this.pending = {
      title,
      detail,
      cue,
      text: commentary[cue][2],
      focus,
      priority,
      tick,
      team,
      report,
    };
  }

  private kill(killer: Unit | undefined, victim: Unit, where: Point) {
    const g = this.g;
    // The simulation has already reset this counter.
    const streak = this.lastKill.get(victim.id)?.streak ?? 0;
    this.lastKill.delete(victim.id);
    if (streak >= 3) this.stories.stopped.add(victim.id);
    if (killer?.kind !== 'hero') {
      const takes: Cue[] = ['execution', 'denial', 'exec'];
      if (killer?.kind === 'tower') takes.unshift('execTower');
      this.offer('Execution', takes, who(victim) + location(where), where, takedown, 12);
      return;
    }
    const rivalry = this.stories.kill(killer, victim, where);
    const rematch = rivalry.previous === victim.team;
    this.pacing.record('kill', killer, where, victim);
    const team = killer.team;
    const side = (blue: Cue, red: Cue) => byTeam(team, blue, red);
    const prev = this.previous;
    this.previous = { team, tick: g.tick, where };
    const last = this.lastKill.get(killer.id);
    const chain = last && g.tick - last.tick <= 10 * HZ ? last.chain + 1 : 1;
    this.lastKill.set(killer.id, { tick: g.tick, streak: killer.spree, chain });
    const detail = `${who(killer)} takes down ${who(victim)}`;
    const report: Report = { kind: 'kill', killer, victim, chain };
    const call = (title: string, choices: Cue | Cue[], priority = takedown) =>
      this.offer(title, choices, detail, where, priority, 0, team, report);
    if (!prev) {
      call('First blood', side('firstBlue', 'firstRed'), major);
    } else if (!g.heroes.some((u) => u.team === victim.team && u.alive)) {
      call('Ace', [side('aceBlue', 'aceRed'), 'wiped', 'rushAce'], major);
    } else if (streak >= 3) {
      this.offer(
        'Shutdown',
        [side('shutdownBlue', 'shutdownRed'), 'shutdown', 'bountyDown', 'stopShut'],
        `${detail} · +${shutdown(streak)} gold`,
        where,
        major,
        0,
        team,
        { ...report, bounty: shutdown(streak) },
      );
    } else if (chain >= 2) {
      const double: Cue[] = [
        'double',
        side('doubleBlue', 'doubleRed'),
        'doubleAgain',
        'doublePlay',
        'doubleNow',
        'rushDouble',
      ];
      call(
        'Multi-kill',
        chain === 2 ? double : chain === 3 ? ['triple', 'threeNow', 'rushTriple'] : 'multi',
        major,
      );
    } else if (
      killer.alive &&
      health(killer) < 0.16 &&
      g.tick - killer.damageLog[victim.id] < 4 * HZ
    ) {
      call('Turnaround', [side('reversalBlue', 'reversalRed'), 'reversal']);
    } else if (
      prev.team !== team &&
      g.tick - prev.tick <= 8 * HZ &&
      near(prev.where, where, 1800)
    ) {
      const trades: Cue[] = [
        side('tradedBlue', 'tradedRed'),
        'traded',
        'newTrade',
        'back',
        'clapBack',
        'stopTrade',
      ];
      if (g.heroes.filter((h) => !h.alive).length === 2 && !victim.alive) trades.push('tradeEven');
      call('Trade', trades);
    } else if (
      rematch &&
      killer.spree < 3 &&
      g.tick - (this.last.get('Rematch') ?? -Infinity) > 40 * HZ
    ) {
      const options: Cue[] = ['avenge', side('avengeBlue', 'avengeRed')];
      if (rivalry.wins[0] === rivalry.wins[1]) options.push('avengeAgain');
      call('Rematch', options);
    } else if (killer.spree >= 3) {
      const n = killer.spree;
      const run: Cue[] =
        n === 3
          ? ['three', 'spree']
          : n === 4
            ? ['four', 'fourAlt']
            : n === 5
              ? ['five', 'fiveAlt']
              : ['roll', side('rollBlue', 'rollRed'), 'multi'];
      if (run.every((c) => g.tick - (this.played.get(c) ?? -Infinity) < reuseTicks))
        run.push('killLate', side('finishBlue', 'finishRed'), 'fallen');
      this.offer('Kill streak', run, `${detail} · ${n} straight`, where, takedown, 0, team, report);
    } else {
      const diff = kills(g, team) - kills(g, 1 - team);
      const finisher = heroCalls[killer.hero][1];
      const lines: Cue[] = [];
      if (this.pacing.level(where) === 3) lines.push('fightDrop');
      if (diff === 0 && kills(g, team) > 0) lines.push('even');
      if (diff === 1) lines.push(side('aheadBlue', 'aheadRed'));
      // "Fee is low" followed by "Fee gets the kill" is misleading in a mirror matchup.
      if (killer.hero !== victim.hero) lines.push(finisher);
      lines.push(
        side('killBlue', 'killRed'),
        side('catchBlue', 'catchRed'),
        side('finishBlue', 'finishRed'),
        side('winBlue', 'winRed'),
        side('pickBlue', 'pickRed'),
        side('quickBlue', 'quickRed'),
        side('snatchBlue', 'snatchRed'),
        'fallen',
        'falling',
        'death',
      );
      if (g.tick - prev.tick < 12 * HZ && prev.team === team)
        lines.push('killLate', 'oneMore', 'anotherFalls');
      call('Takedown', lines);
    }
  }

  private fight(u: Unit, v: Unit, damage: number) {
    const g = this.g;
    const first = this.firstHits;
    this.firstHits = false;
    this.pacing.record('hit', u, v, v, damage);
    const hp = health(v);
    if (hp < warningHealth) {
      const named = heroCalls[v.hero][0];
      const cues: Cue[] = [];
      if (u.alive && health(u) < warningHealth && near(u, v, 1100))
        cues.push('bothLow', 'both', 'lowPair');
      if (hp < 0.1) cues.push('critical', byTeam(v.team, 'blueLast', 'redLast'), 'lastLife');
      if (hp < 0.06) cues.push('criticalAgain', 'noHealth');
      if (hp < 0.14 && this.pacing.level(v) >= 2) cues.push('turnLow');
      cues.push(named);
      const other = inCombat[v.hero][1];
      cues.push(other);
      cues.push(
        byTeam(v.team, 'lowBlue', 'lowRed'),
        'low',
        'lowAgain',
        byTeam(v.team, 'narrowBlue', 'narrowRed'),
        'finishNow',
        'dangerEscape',
        'dangerAsk',
        'half',
        'checkLife',
        'caughtLow',
        'soLow',
        'haveToGo',
        byTeam(v.team, 'blueHurt', 'redHurt'),
      );
      this.offer('In danger', cues, warningDetail(v), v, danger, 5, v.team);
      return;
    }
    if (!near(u, v, 1200)) return;
    const detail = matchup(u, v) + location(v);
    if (v.stun || v.charm || v.root)
      this.offer(
        'Crowd control',
        [
          v.stun ? 'stun' : v.charm ? 'charm' : 'root',
          'foundOne',
          'stopCatch',
          'catchWait',
          'catchWatch',
        ],
        detail,
        v,
        fight,
        29,
      );
    else if (g.towers.some((t) => t.targeting(u)))
      this.offer('Tower dive', ['dive', 'dives', 'seeDive', 'stopDive'], detail, u, fight, 25);
    else if (first) this.offer('Skirmish', 'firstHits', detail, v, fight);
    else if (damage >= 30 && g.tick - (this.last.get('Skirmish') ?? -Infinity) >= 5 * HZ) {
      const nearby = g.heroes.filter((h) => h.alive && near(h, v, 1000));
      const attackers = nearby.filter((h) => h.team === u.team).length;
      const cues: Cue[] = [];
      const heat = this.pacing.level(v);
      if (nearby.length >= 5) {
        if (heat === 3) cues.push('fullFight', 'teamfight', 'brawl', 'allIn');
        else cues.push('lineUp', 'many', 'swarm');
      }
      if (nearby.length >= 4 && heat >= 2)
        cues.push('pullIn', 'moreIn', 'seeAll', 'joinBattle', 'growing');
      if (heat >= 2) cues.push('pushDamage', 'spellRush', 'fightTurn', 'theyGo');
      if (nearby.length === 3 && attackers === 2) cues.push('collapse', 'outnumber');
      const place = location(v);
      if (place.includes('base')) cues.push('baseFight');
      else if (place) cues.push((['topFight', 'midFight', 'bottomFight'] as const)[laneAt(v)]);
      if (nearby.length === 2 && g.tick - u.damageLog[v.id] < 2 * HZ)
        cues.push(
          'duel',
          'backForth',
          'respond',
          byTeam(u.team, 'blueScrap', 'redScrap'),
          'twoSide',
          'tradeKeep',
        );
      if (damage >= v.max * 0.15) cues.push('pressure', 'chunk', 'damage', 'moreBurst', 'tankHit');
      if (hp < 0.5) cues.push('halfHit');
      if (v.totalShield > 0) cues.push('shield');
      if (place && !place.includes('base'))
        cues.push((['pressureTop', 'pressureMid', 'pressureBot'] as const)[laneAt(v)]);
      const active = inCombat[u.hero][0];
      if (u.hero !== 'lancelot' || near(u, v, 400)) cues.push(active);
      cues.push(
        byTeam(u.team, 'pokeBlue', 'pokeRed'),
        'connect',
        'hitAgain',
        'more',
        'test',
        'exchange',
        'hereTheyGo',
      );
      if (health(u) > hp + 0.15) cues.push(byTeam(u.team, 'pressureBlue', 'pressureRed'));
      const cue = oldest(this.played, cues);
      this.offer('Skirmish', cue, detail, cue === active ? u : v, fight);
    }
  }

  private tower(v: Unit, where: Point) {
    const g = this.g;
    this.stories.capture(1 - v.team, where, true);
    const side = byTeam(1 - v.team, 'towerBlue', 'towerRed');
    let cues: Cue[];
    if (this.firstTower) cues = ['towerFirst'];
    else if (v.tier === 4) {
      const another = g.towers.some((t) => t.team === v.team && t.tier === 4 && t.alive);
      if (another) cues = ['oneLeft', 'turretLeft'];
      else cues = g.locked(g.cores[v.team]) ? [side, 'towerNext'] : ['exposed', 'noTurrets'];
    } else if (v.tier === 3)
      cues = [
        'towerBase',
        side,
        (['towerTop', 'towerMid', 'towerBottom'] as const)[v.lane],
        'towerNext',
        'inhibOpen',
      ];
    else cues = [(['towerTop', 'towerMid', 'towerBottom'] as const)[v.lane], side, 'towerNext'];
    this.firstTower = false;
    if (v.tier < 4) cues.push('ohTower', 'stopPush');
    this.offer('Turret down', cues, `${teamNames[v.team]}’s ${turret(v)}`, where, takedown);
  }

  private events() {
    const g = this.g;
    for (const e of g.effects) {
      const u = g.get(e.from),
        v = g.get(e.to);
      if (e.kind === 'fall' && v?.kind === 'hero') this.kill(u, v, e.b);
      if (e.kind === 'fall' && v?.kind === 'tower') this.tower(v, e.b);
      if (e.kind === 'inhib' && v) {
        const open = g.inhibitors.filter((i) => i.team === v.team && !i.alive).length;
        this.offer(
          'Inhibitor down',
          open > 1 ? ['inhibNext', 'brokenAgain'] : ['inhib', 'broken', 'brokenAgain'],
          `${teamNames[v.team]} · ${laneNames[v.lane]} lane`,
          e.b,
          major,
        );
      }
      if (e.kind === 'plate' && v?.alive)
        this.offer('Tower plating', ['plate', 'plateAgain'], turret(v), v, fight, 12);
      if (!u) continue;
      if (e.kind === 'recall' && this.pending?.focus === u) this.pending = undefined;
      if (e.kind === 'spawn' && u.monsterKind === 'scuttle')
        this.offer('River', 'riverSpawn', u.idLabel, u, routine, 200);
      if (
        e.kind === 'cast' &&
        e.primaryCast &&
        e.value < 3 &&
        g.tick >= 60 * HZ &&
        g.heroes.some((h) => h.team !== u.team && h.alive && near(h, u, 1000))
      ) {
        const spell = abilities[u.hero][e.value];
        if (spell)
          this.offer(
            'Ability',
            spell,
            who(u) + ' · ' + heroes[u.hero].skills[e.value].name,
            u,
            fight,
            9,
          );
      }
      if (e.kind === 'objective') {
        this.stories.capture(u.team, e.b, false, e.value <= 2);
        const count = g.drakes[u.team];
        const drake: Cue = count === 3 ? 'soulPoint' : byTeam(u.team, 'drakeBlue', 'drakeRed');
        const objective = [
          drake,
          'soul',
          'elder',
          'herald',
          byTeam(u.team, 'baronBlue', 'baronRed'),
        ] as const;
        const name = [`Drake #${count}`, 'Dragon Soul', 'Elder Dragon', 'Rift Herald', 'Baron'];
        this.offer(
          'Objective',
          objective[e.value - 1],
          `${who(u)} · ${name[e.value - 1]}`,
          e.b,
          major,
        );
      }
      if (e.kind === 'spawn' && u.monsterKind) {
        const cue = (
          { drake: 'drakeUp', baron: 'baronUp', herald: 'heraldUp', elder: 'elderUp' } as Partial<
            Record<MonsterKind, Cue>
          >
        )[u.monsterKind];
        if (cue) this.offer('River', cue, u.idLabel, u, fight);
      }
      if (e.kind === 'level' && u.level === 2 && g.tick < 100 * HZ)
        this.offer('Level two', 'two', who(u) + location(u), u, routine, 100);
      if (e.kind === 'level' && u.level === 6)
        this.offer(
          'Level six',
          g.heroes.every((h) => h === u || h.level < 6) ? 'levelFirst' : 'level',
          `${who(u)} · ${heroes[u.hero].skills[3].name}`,
          u,
          routine,
          100,
        );
      if (e.kind === 'cast' && e.value === 3 && e.primaryCast) {
        if (g.heroes.some((h) => h.team !== u.team && h.alive && near(h, u, 1250)))
          this.pacing.record('ultimate', u, u);
        const named = heroCalls[u.hero][2];
        const cues: Cue[] = [
          named,
          byTeam(u.team, 'ultBlue', 'ultRed'),
          'ultimate',
          'ultLook',
          'ultRush',
          'diveUlt',
        ];
        if (this.pacing.level(u) === 3) cues.push('spellRush');
        this.offer('Ultimate', cues, `${who(u)} · ${heroes[u.hero].skills[3].name}`, u, fight, 18);
      }
      if (e.kind === 'attack' && g.waveCount === 1 && u.kind === 'minion' && v?.kind === 'minion')
        this.offer('First clash', 'clash', `${laneNames[v.lane]} lane`, v, routine, 30);
      if (e.kind !== 'hit' || !v?.alive) continue;
      if (v.kind === 'tower' && v.hp < v.max * 0.3)
        this.offer(
          'Siege',
          [byTeam(v.team, 'siegeBlue', 'siegeRed'), 'siege'],
          `${teamNames[v.team]}’s ${turret(v)}`,
          v,
          fight,
          30,
        );
      if (u.kind !== 'hero') continue;
      if (v.monsterKind && monsters[v.monsterKind].epic) {
        const contest = g.heroes.some((h) => h.team !== u.team && h.alive && near(h, v, 1100));
        const cue = v.monsterKind === 'drake' ? byTeam(u.team, 'pitBlue', 'pitRed') : 'pitOther';
        const calls: Cue[] = contest ? ['contest', 'bothTeams'] : [cue, 'pit'];
        if (v.monsterKind === 'herald') calls.unshift('heraldStart');
        if (v.hp < v.max * 0.18) calls.unshift('last');
        this.offer('At the pit', calls, `${who(u)} · ${v.idLabel}`, v, fight, 18);
      }
      if (v.kind === 'hero' && u.team !== v.team) this.fight(u, v, e.value);
    }
  }

  private opening() {
    const g = this.g;
    if (g.tick === FIRST_WAVE_TICK + 1 && g.waveCount === 1) {
      const wave = g.units.find((u) => u.kind === 'minion' && u.lane === 1);
      if (wave) this.offer('First wave', 'wave', '', wave);
    }
    if (g.tick === CAMP_SPAWN_TICK) {
      const [a, b] = g.heroes.filter((h) => h.lane === 3);
      this.offer('Jungle', 'jungle', matchup(a, b), b);
    }
  }

  // Return to a play only if its consequences still matter.
  private aftermath() {
    const g = this.g;
    const { title, focus, detail } = this.current;
    if (title === 'In danger') {
      const u = g.heroes.find((h) => h === focus);
      if (
        u?.alive &&
        g.tick - u.lastHit >= 1.5 * HZ &&
        !g.heroes.some((h) => h.team !== u.team && h.alive && near(h, u, 1150))
      )
        this.offer(
          'Escape',
          ['saved', 'escaped', 'reset', 'safe', 'savedAgain'],
          who(u) + location(u),
          u,
          routine,
          45,
        );
      return;
    }
    if (title === 'First blood')
      this.offer('First blood gold', ['bonus', 'firstLife', 'firstGold'], detail, focus);
    if (title === 'Inhibitor down') this.offer('Open lane', 'supers', detail, focus, routine, 100);
    if (title === 'Shutdown' && this.current.report?.kind === 'kill')
      this.offer('Bounty', 'bounty', detail, focus, routine, 90, undefined, this.current.report);
    if (this.pending || !this.previous || g.tick - this.previous.tick > 10 * HZ) return;
    const alive = (team: number) => g.heroes.filter((h) => h.team === team && h.alive).length;
    const a = alive(0),
      b = alive(1);
    if (Math.abs(a - b) < 2) {
      if (
        title === 'Takedown' &&
        a + b === 9 &&
        g.heroes.some((h) => !h.alive && h.respawn > 5 * HZ && h.lane !== 3)
      )
        this.offer('Respawn', 'free', detail, focus, routine, 180);
      return;
    }
    const behind = a < b ? 0 : 1;
    const pressure = g.towers.some(
      (t) => t.team === behind && t.alive && g.tick - t.lastHit < 3 * HZ,
    );
    const cue = pressure
      ? byTeam(behind, 'holdBlue', 'holdRed')
      : byTeam(1 - behind, 'numbersBlue', 'numbersRed');
    this.offer(
      'Numbers',
      [cue, 'numbers'],
      `Heroes alive · Blue ${a} to Red ${b}`,
      focus,
      routine,
      55,
    );
  }

  private update() {
    const g = this.g;
    const [a, b] = this.stories.scores;
    const score = `Blue ${a} to Red ${b}`;
    const gold = this.stories.gold;
    const lead = Math.abs(gold);
    const team = gold > 0 ? 0 : 1;
    const old = this.goldLead;
    if (lead >= 500 || Math.abs(old) >= 500) this.goldLead = gold;
    const stats = `${teamNames[team]} +${lead.toLocaleString('en-US')} gold`;
    let money: Cue | undefined;
    if (lead >= 500 && Math.abs(old) >= 500 && gold * old < 0)
      money = byTeam(team, 'flipBlue', 'flipRed');
    else if (lead >= 500 && gold * (a - b) < 0) money = byTeam(team, 'oddBlue', 'oddRed');
    else if (lead < 250 && a + b >= 4) money = 'close';
    else if (lead > 0 && lead < Math.abs(old) - 800) money = 'narrow';
    else if (lead >= Math.abs(old) + 700) money = byTeam(team, 'moneyBlue', 'moneyRed');
    if (money) this.offer('Gold lead', money, lead ? stats : 'Even gold', this.focus, routine, 50);
    if (!this.pending && g.waveCount > 0 && g.tick < 240 * HZ) {
      const junglers = g.heroes.filter((h) => h.lane === 3);
      const [blue, red] = junglers;
      const jungler = blue.jungleCamps > red.jungleCamps ? blue : red;
      if (jungler.alive && jungler.jungleCamps > 0) {
        if (jungler.jungleCamps <= 2 && g.tick < 150 * HZ)
          this.offer('First clear', 'jungleStart', who(jungler), jungler);
        if (Math.abs(blue.jungleCamps - red.jungleCamps) >= 2)
          this.offer(
            'Jungle lead',
            'clear',
            `Camps · Blue ${blue.jungleCamps} to Red ${red.jungleCamps}`,
            jungler,
          );
      }
      if (!this.pending && a + b === 0) this.offer('Opening', 'quiet', '', this.focus);
      if (!this.pending && lead < 700) {
        const cue =
          lead < 100 ? 'evenEarly' : lead < 240 ? 'stillEven' : byTeam(team, 'blueEdge', 'redEdge');
        this.offer('Gold lead', cue, lead ? stats : 'Even gold', this.focus, routine, 45);
      }
    }
    if (!this.pending && a + b > 0 && this.lastScore !== score) {
      const scores: Cue[] =
        a === b
          ? ['equal', 'tied']
          : [
              byTeam(a > b ? 0 : 1, 'killsBlue', 'killsRed'),
              byTeam(a > b ? 0 : 1, 'swingBlue', 'swingRed'),
            ];
      if (Math.abs(a - b) === 1) scores.unshift('closeKills');
      this.offer('Score check', scores, score, this.focus, routine, 80);
      if (this.pending) this.lastScore = score;
    }
    if (!this.pending) {
      const target = g.heroes.find((h) => h.alive && h.spree >= 3);
      if (target)
        this.offer(
          'Bounty watch',
          ['target', 'targetTwo'],
          `${who(target)} · +${shutdown(target.spree)} gold`,
          target,
          routine,
          105,
        );
    }
    if (!this.pending) {
      const laner = g.heroes.find(
        (h) =>
          h.alive &&
          h.lane < 2 &&
          laneAt(h) === h.lane &&
          g.heroes.some(
            (v) =>
              v.team !== h.team &&
              v.alive &&
              v.lane === h.lane &&
              h.level - v.level >= 2 &&
              near(h, v, 1800),
          ),
      );
      if (laner)
        this.offer('Level lead', 'difference', who(laner) + location(laner), laner, routine, 95);
    }
    const leader = g.heroes.reduce((a, b) => (a.cs > b.cs ? a : b));
    if (!this.pending && leader.alive && leader.cs >= this.lastFarm + 15) {
      const cues: Cue[] = ['farm'];
      if (leader.lane < 3 && laneAt(leader) === leader.lane)
        cues.unshift((['farmTop', 'farmMid', 'farmBottom'] as const)[leader.lane]);
      this.offer(
        'Farm check',
        cues,
        `${who(leader)} · ${leader.cs} last hits`,
        leader,
        routine,
        85,
      );
      if (this.pending) this.lastFarm = leader.cs;
    }
  }

  // Decide which stories are worth a change of scene before they go on air.
  // Once a line is selected, it owns the shot, including interruptions.
  private canCut(priority: number) {
    const { tick, heroes } = this.g;
    const hold = priority === fight ? 7 : 14;
    if (tick - this.lastCut < hold * HZ) return false;
    if (this.pacing.level(this.focus) > 0) return false;
    return !heroes.some(
      (h) =>
        h.alive &&
        near(h, this.focus, 1450) &&
        (tick - h.lastHeroHit < 2 * HZ || this.g.get(h.winding)?.kind === 'hero'),
    );
  }

  // A fresh call can select a hero on the final tick of recall. Detach
  // immediately so the next simulation step can't move the camera to spawn.
  private cameraTarget(focus: Point): Point {
    const hero = this.g.heroes.find((h) => h === focus);
    return hero && (!hero.alive || hero.recall > 0) ? { x: hero.x, z: hero.z } : focus;
  }

  tick(): Call | undefined {
    const g = this.g;
    if (this.current.tick === g.tick || this.current.title === 'Victory') return;
    const subject = this.cameraTarget(this.focus);
    if (subject !== this.focus) this.current = { ...this.current, focus: subject };
    // Results survive the previous phrase. A stun or a warning is only
    // interesting while it is happening.
    if (this.pending) {
      const { priority, tick, title, focus, cue } = this.pending;
      const ttl =
        priority >= takedown
          ? Math.max(4, secondsFor(this.current) + 0.15)
          : priority === routine
            ? 4
            : priority === danger
              ? 0.8
              : 1.15;
      if (g.tick - tick > ttl * HZ) this.pending = undefined;
      else if (title === 'In danger') {
        // Healing, shields or another hit can change the situation during a handoff.
        const hero = focus as Unit;
        if (!hero.alive || hero.stasis || health(hero) >= warningHealth) this.pending = undefined;
        else this.pending.detail = warningDetail(hero);
      } else if (title === 'Crowd control') {
        const hero = focus as Unit;
        const active =
          cue === 'stun' || cue === 'charm' || cue === 'root'
            ? hero[cue]
            : hero.stun || hero.charm || hero.root;
        if (!hero.alive || !active) this.pending = undefined;
      } else if (title === 'Tower dive' && !g.towers.some((t) => t.targeting(focus as Unit)))
        this.pending = undefined;
    }
    if (g.winner !== -1) {
      this.stories.update();
      const { cue, detail } = this.stories.ending(g.winner);
      this.offer('Victory', cue, detail, g.cores[1 - g.winner], major + 1);
    } else {
      if (g.tick <= CAMP_SPAWN_TICK + 1) this.opening();
      this.events();
      this.stories.update();
      const finish = g.cores.find(
        (core) => core.hp < core.max * 0.15 && g.tick - core.lastHit < HZ,
      );
      if (finish) {
        this.finishSince ??= g.tick;
        this.pending = undefined;
        // Stay with the speaker until the closing call. During silence the
        // camera can already show the final hit without a last-second warning.
        if (g.tick - this.finishSince < 1.1 * HZ) {
          if (g.tick - this.current.tick >= secondsFor(this.current) * HZ)
            this.current = { ...this.current, focus: finish };
          return;
        }
      } else this.finishSince = undefined;
      const elapsed = (g.tick - this.current.tick) / HZ;
      const resolving = (this.pending?.priority ?? 0) >= takedown;
      const siege = g.cores.find((core) => g.tick - core.lastHit < 2 * HZ);
      const pause = this.pacing.pause(
        this.current,
        siege ? danger : (this.pending?.priority ?? routine),
        this.stories.answering(this.current),
      );
      if (elapsed < secondsFor(this.current) + pause) {
        let event = this.pending;
        if (
          siege &&
          this.current.title !== 'Base defense' &&
          !resolving &&
          g.tick - siege.lastHit < 0.6 * HZ
        )
          event = nexusCall(g, this.current, this.played, siege, this.lastPush);
        if (!event) return;
        const cut = this.pacing.cut(this.current, event, this.played);
        if (!cut) return;
        return this.present(cut);
      }
      if (
        this.pending?.priority === fight &&
        !near(this.pending.focus, this.focus, 1500) &&
        !this.canCut(fight)
      )
        this.pending = undefined;

      if (!this.pending) {
        const drake = g.camps.find(
          (c) =>
            c.stage === 'drake' &&
            c.respawnAt - g.tick <= 30 * HZ &&
            c.respawnAt - g.tick >= 27 * HZ,
        );
        if (drake) {
          const team = g.drakes.indexOf(3);
          this.offer(
            'Dragon watch',
            team === -1 ? 'dragonSoon' : 'drakes',
            team === -1 ? '' : `${teamNames[team]} · 3 drakes`,
            drake,
            routine,
            90,
          );
        }
      }
      if (siege && (this.pending?.priority ?? 0) < takedown) {
        const attack = 1 - siege.team;
        const answer = byTeam(attack, 'threatBackBlue', 'threatBackRed');
        if (this.stories.held(attack) && siege.hp > siege.max * 0.65 && !this.played.has(answer))
          this.offer('Base defense', answer, teamNames[siege.team] + '’s Nexus', siege, danger);
        else this.pending = nexusCall(g, this.current, this.played, siege, this.lastPush);
      }
      if (!siege && !this.pending && this.current.priority >= danger) this.aftermath();
      // Answer a question over a routine hit, never over the payoff.
      const canCut = this.canCut(routine);
      if (!siege && this.stories.answering(this.current)) {
        if (
          !this.pending ||
          this.pending.priority === routine ||
          (this.pending.priority === fight &&
            this.pacing.level(this.pending.focus) < 2 &&
            !['Ultimate', 'At the pit', 'Tower dive'].includes(this.pending.title))
        )
          this.pending = this.stories.next(this.current, this.played, canCut) ?? this.pending;
      } else if (
        !this.pending ||
        this.pending.title === 'Skirmish' ||
        this.pending.title === 'Ability'
      )
        this.pending = handoff(g, this.current, this.played) ?? this.pending;
      if (!this.pending) this.pending = this.pacing.settle(this.current, this.played);
      if (
        !siege &&
        !this.pending &&
        g.tick > 95 * HZ &&
        g.tick - this.lastUpdate >= 18 * HZ &&
        this.pacing.level(this.focus) < 2 &&
        this.current.priority === routine
      ) {
        this.lastUpdate = g.tick;
        this.update();
      }
      if (!this.pending && !siege && this.pacing.level(this.focus) < 2)
        this.pending = this.stories.next(this.current, this.played, canCut);
    }
    const next = this.pending ?? coverage(g, this.current, this.played, this.canCut(routine));
    return this.present(next);
  }

  private present(next: Call): Call {
    const g = this.g;
    this.pending = undefined;
    this.last.set(next.title, g.tick);
    if (next.title === 'Base defense' && next.priority > 0) this.lastPush = g.tick;
    if (!near(next.focus, this.focus, 1500)) this.lastCut = g.tick;
    const voiced = this.live.present(
      { ...next, tick: g.tick },
      g,
      this.stories.scores,
      this.stories.gold,
    );
    // A named reaction replaces the entire take. Keep the unused recording
    // available for the next play instead of spending both at once.
    if (
      voiced.speech?.parts[0].track !== 'live' ||
      (next.report?.kind !== 'kill' &&
        next.report?.kind !== 'milestone' &&
        next.title !== 'In danger')
    )
      this.played.set(next.cue, g.tick);
    this.current = this.pacing.present({ ...voiced, focus: this.cameraTarget(voiced.focus) });
    return this.current;
  }
}
