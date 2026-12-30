import { bases, groves, lanes, laneNames, mapName, routePoint, type Point } from '../game/map';
import { dialog, el } from './common';

// The map and the three highlighted routes share the simulation's waypoints.
function location(p: Point) {
  return `${50 + p.x / 100},${50 + p.z / 100}`;
}

export function chart(compact = false) {
  const forts = bases
    .map(
      (base, team) => `
   <g class="territory ${team ? 'ember' : 'azure'}">
    <g transform="translate(${location(base)})">
      <path d="M0 -7 6 0 0 7 -6 0Z" stroke="#ffe5ad" stroke-width="0.9"/>
      <path d="M0 -4 2.6 0 0 4 -2.6 0Z" fill="#fff5c5"/>
    </g>
    ${lanes
      .map((_, lane) =>
        [1, 2]
          .map(
            (tier) => `
      <g transform="translate(${location(routePoint(team, lane, tier))})">
       <circle r="2.75" stroke="#092130" stroke-width=".9"/>
       <circle r="1.05" fill="#fff8cd"/>
      </g>`,
          )
          .join(''),
      )
      .join('')}
   </g>`,
    )
    .join('');
  const forest = compact
    ? ''
    : groves
        .map(
          (g) => `
    <g transform="translate(${location(g)}) scale(${g.r / 500})" fill="#3a8270" stroke="#133b3a" stroke-width=".65">
      <path d="M-2 -3 -5 3 1 3Z M2 -5 -1 2 5 2Z M1 -1 -2 5 4 5Z"/>
    </g>`,
        )
        .join('');
  return `<svg class="chart" viewBox="0 0 100 100" ${compact ? 'aria-hidden="true"' : 'role="img" aria-label="Azure Core in the southwest, Ember Core in the northeast. Three lanes, each defended by two towers per team."'} >
    <rect width="100" height="100" rx="4" fill="#0f3535"/>
    <path d="M0 0H100V100H0Z" stroke-width="6" stroke="#09272d" fill="none"/>
    <path d="M-3 -3 23 23 33 38 62 62 72 69 104 105" fill="none" stroke="#246374" stroke-width="8"/>
    ${forest}
    ${lanes.map((path, i) => `<polyline class="lane lane${i}" points="${path.map(location).join(' ')}" stroke-linejoin="round" fill="none" stroke="#b69f69" stroke-width="${compact ? 4 : 2.5}"/>`).join('')}
    ${forts}
  </svg>`;
}

export function showMap() {
  dialog(
    `<div class="overline">5v5 battleground</div><h2>${mapName}</h2>
    <div class="atlas">
      <div class="parchment">${chart()}</div>
      <div class="routeGuide">
        <div class="lanes" role="group" aria-label="Highlight a lane">
          ${laneNames.map((name, i) => `<button data-lane="${i}" aria-pressed="false">${name}</button>`).join('')}
        </div>
        <div id="laneTip" aria-live="polite"></div>
        <p>Escort your minions past both enemy towers in one lane. Destroy the exposed Core to win.</p>
        <div class="legend"><span class="azure">Azure</span><span class="ember">Ember</span></div>
      </div>
    </div>
    <button class="gold" data-do="close">Choose hero</button>`,
    'mapPanel',
  );
  const tips = [
    'Top lane follows the western and northern walls. Two allies usually guard it.',
    'Mid lane crosses the river at the central bridge. It’s the shortest path between Cores.',
    'Bottom lane follows the southern and eastern walls. Two allies usually guard it.',
  ];
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-lane]');
  function highlight(lane: number) {
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === lane)));
    document
      .querySelectorAll('.atlas .lane')
      .forEach((l, i) => l.classList.toggle('lit', i === lane));
    el('#laneTip').textContent = tips[lane];
  }
  buttons.forEach((button, i) => {
    button.onclick = () => highlight(i);
  });
  highlight(1);
}
