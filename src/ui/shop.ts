import { heroes } from '../game/heroes';
import {
  SLOTS,
  builds,
  openingItems,
  describe,
  gear,
  purchase,
  recommended,
  refund,
  type ItemTier,
} from '../game/items';
import type { Unit } from '../game/units';
import { dialog, modal } from './common';
import { icon } from './icons';

function itemDetails(i: number) {
  const item = gear[i];
  return [...new Set([describe(i), item.passiveText, item.activeText].filter(Boolean))];
}

export function itemIcon(i: number) {
  const item = gear[i];
  const x = ((item.cell % 4) * 100) / 3;
  const y = (Math.floor(item.cell / 4) * 100) / 3;
  const cls = item.sheet === 'extra' ? 'itemArt extra' : 'itemArt';
  const filter = item.tint ? `;--tint:${item.tint}` : '';
  return `<i class="${cls}" style="--x:${x}%;--y:${y}%${filter}" title="${item.name} (${item.price}g) · ${itemDetails(i).join(' — ')}"></i>`;
}

type Tab = 'recommended' | 'starter' | 'basic' | 'epic' | 'boots' | 'legendary';
const TABS: [Tab, string][] = [
  ['recommended', 'Recommended'],
  ['starter', 'Starter'],
  ['basic', 'Basic'],
  ['epic', 'Epic'],
  ['boots', 'Boots'],
  ['legendary', 'Legendary'],
];

export class Shop {
  private selected = 0;
  private slot = -1;
  private tab: Tab = 'recommended';
  private panel: HTMLElement;
  private signature = '';

  constructor(
    private hero: Unit,
    private trade: (type: 'buy' | 'sell', index: number) => void,
    private tick = 0,
  ) {
    const next = recommended(hero.hero, hero.items, hero.gold, tick, hero.lane === 3);
    this.selected = next === -1 ? builds[hero.hero][0] : next;
    dialog('<div class="shopBody"></div>', 'store');
    this.panel = modal.querySelector('.shopBody')!;
    this.panel.onclick = (event) => {
      const b = (event.target as Element).closest('button');
      if (!b) return;
      if (b.dataset.tab) {
        this.tab = b.dataset.tab as Tab;
      } else if (b.dataset.item !== undefined) {
        this.selected = Number(b.dataset.item);
        this.slot = -1;
      } else if (b.dataset.slot !== undefined) {
        this.slot = Number(b.dataset.slot);
        this.selected = hero.items[this.slot];
      } else if (b.dataset.trade === 'buy') this.trade('buy', this.selected);
      else if (b.dataset.trade === 'sell') this.trade('sell', this.slot);
      else return;
      this.update();
    };
    this.panel.oncontextmenu = (event) => {
      event.preventDefault();
      const b = (event.target as Element).closest<HTMLButtonElement>('[data-item]');
      if (!b || !hero.canShop) return;
      const i = Number(b.dataset.item);
      if (hero.hero === 'leif' && hero.alive && !hero.inBase && gear[i].tier === 'consumable')
        return;
      const choice = purchase(hero.items, i);
      if (!choice.blocked && choice.cost <= hero.gold) this.trade('buy', i);
    };
    this.update();
  }

  update(tick = this.tick) {
    this.tick = tick;
    const u = this.hero;
    if (this.slot !== -1 && u.items[this.slot] !== this.selected) this.slot = -1;
    const i = this.selected;
    const stats = {
      AD: u.power,
      AP: u.ap,
      AS: u.as.toFixed(2),
      Crit: u.critChance + '%',
      Haste: u.abilityHaste,
      MS: Math.round(u.moveSpeed),
      HP: u.max,
      Armor: u.armor,
      MR: u.ward,
    };
    const forgeOnly = u.hero === 'leif' && u.alive && !u.inBase && u.canForge;
    const key = [this.tab, i, this.slot, u.canShop, forgeOnly, u.level, ...u.items].join('/');
    const { cost, blocked: rawBlocked } = purchase(u.items, i);
    const blocked =
      forgeOnly && gear[i].tier === 'consumable'
        ? 'Fountain required'
        : rawBlocked;
    if (this.signature !== key) {
      this.signature = key;
      const item = gear[i];
      const button = (id: number) => {
        const choice = purchase(u.items, id);
        const owned = u.items.includes(id);
        return `<button data-item="${id}" aria-label="${gear[id].name}" aria-pressed="${this.slot === -1 && i === id}" class="${owned ? 'owned' : ''}">
         ${itemIcon(id)}<span>${owned && gear[id].tier === 'legendary' ? 'Owned' : choice.cost}</span></button>`;
      };
      const byTier = (...tiers: ItemTier[]) =>
        gear.flatMap((g, id) => (tiers.includes(g.tier) ? [id] : []));

      const tabsHtml = `<div class="shopTabs">${TABS.map(
        ([id, label]) =>
          `<button data-tab="${id}" class="${this.tab === id ? 'active' : ''}">${label}</button>`,
      ).join('')}</div>`;

      let shelfHtml = '';
      if (this.tab === 'recommended') {
        const startList = [...new Set(openingItems(u.hero, u.lane === 3))];
        shelfHtml = `
          <h3>Starter · ${heroes[u.hero].name}</h3>
          <div class="wares grid6">${startList.map(button).join('')}</div>
          <h3>Core Build</h3>
          <div class="wares grid6">${builds[u.hero].map(button).join('')}</div>
          <h3>Components</h3>
          <div class="wares grid6">${byTier('basic').slice(0, 12).map(button).join('')}</div>`;
      } else if (this.tab === 'starter') {
        shelfHtml = `<h3>Starter & Consumables</h3><div class="wares grid6">${byTier('consumable', 'starter').map(button).join('')}</div>`;
      } else if (this.tab === 'basic') {
        shelfHtml = `<h3>Basic Components</h3><div class="wares grid6">${byTier('basic').map(button).join('')}</div>`;
      } else if (this.tab === 'epic') {
        shelfHtml = `<h3>Epic Components</h3><div class="wares grid6">${byTier('epic').map(button).join('')}</div>`;
      } else if (this.tab === 'boots') {
        shelfHtml = `<h3>Boots</h3><div class="wares grid6">${byTier('boots').map(button).join('')}</div>`;
      } else {
        shelfHtml = `<h3>Legendary Items</h3><div class="wares grid6">${byTier('legendary').map(button).join('')}</div>`;
      }

      const buildsFrom = item.parts ?? [];
      const buildsInto = gear.flatMap((g, id) => (g.parts?.includes(i) ? [id] : []));
      const relationIds = buildsFrom.length ? buildsFrom : buildsInto;
      const relationLabel = buildsFrom.length
        ? 'Builds from'
        : buildsInto.length
          ? 'Builds into'
          : '';

      const bag = Array.from({ length: SLOTS }, (_, slot) =>
        u.items[slot] === undefined
          ? '<span class="emptySlot"></span>'
          : `<button data-slot="${slot}" aria-label="Inspect ${gear[u.items[slot]].name}" aria-pressed="${this.slot === slot}">${itemIcon(u.items[slot])}</button>`,
      ).join('');
      const sellPct = item.tier === 'starter' || item.tier === 'consumable' ? 40 : 70;
      const action = !u.canShop
        ? '<button class="outlined" data-do="shopRecall">Recall to buy</button>'
        : this.slot >= 0
          ? forgeOnly
            ? '<button class="outlined" data-do="shopRecall">Recall to sell</button>'
            : `<button class="outlined" data-trade="sell">Sell · ${refund(i)} gold</button>`
          : `<button class="gold" data-trade="buy" ${blocked ? 'disabled' : ''}>${blocked || (forgeOnly ? 'Forge · ' : 'Buy · ') + cost + ' gold'}</button>`;

      const details = itemDetails(i);
      // Redrawing the shelves should leave keyboard focus and scroll position
      // on the selected item, including when gold or inventory changes online.
      const focused = this.panel.querySelector<HTMLButtonElement>('button:focus');
      const catalog = this.panel.querySelector('.catalog');
      const scroll =
        this.panel.querySelector('.shopTabs .active')?.getAttribute('data-tab') === this.tab
          ? catalog?.scrollTop
          : 0;
      this.panel.innerHTML = `
        <div class="shopHead"><h2 id="dialogTitle">Item Shop</h2><b>${icon('coin')} <span id="balance"></span></b>${tabsHtml}</div>
        <div class="shelves">
          <div class="catalog">${shelfHtml}</div>
          <div class="inspection">
            ${itemIcon(i)}<h3>${item.name}</h3>
            <b>${icon('coin')} ${item.price}${cost < item.price && this.slot < 0 ? ' · ' + cost + ' remaining' : ''}</b>
            <p>${details[0] ?? ''}</p>
            ${details
              .slice(1)
              .map((t) => `<div class="itemNote">${t}</div>`)
              .join('')}
            ${relationLabel ? `<div class="relation">${relationLabel}</div><div class="wares">${relationIds.slice(0, 6).map(button).join('')}</div>` : ''}
            ${action}
            <small id="shopHint"></small>
          </div>
        </div>
        <div class="shopFoot">
          <div><h3>Inventory · ${u.items.length} / ${SLOTS}</h3><div class="bag">${bag}</div></div>
          <div class="attributes">
            ${Object.keys(stats)
              .map((name) => `<span>${name} <b></b></span>`)
              .join('')}
          </div>
          <button class="outlined" data-do="close">Back to battle</button>
        </div>`;
      this.panel.dataset.sellPct = String(sellPct);
      if (scroll) this.panel.querySelector('.catalog')!.scrollTop = scroll;
      if (focused) {
        const [key, value] = Object.entries(focused.dataset)[0];
        const next = this.panel.querySelector<HTMLButtonElement>(`button[data-${key}="${value}"]`);
        (next ?? this.panel.querySelector<HTMLButtonElement>('.shopTabs .active'))?.focus({
          preventScroll: true,
        });
      }
    }
    // In multiplayer, buffs and slows can change while the shop is open.
    const values = Object.values(stats);
    this.panel.querySelectorAll('.attributes b').forEach((el, index) => {
      const value = String(values[index]);
      if (el.textContent !== value) el.textContent = value;
    });
    const balance = this.panel.querySelector('#balance')!;
    if (balance.textContent !== String(u.gold)) balance.textContent = String(u.gold);
    const buy = this.panel.querySelector<HTMLButtonElement>('[data-trade=buy]');
    if (buy) buy.disabled = !!blocked || u.gold < cost;
    const hint = this.panel.querySelector('#shopHint')!;
    const sellPct = this.panel.dataset.sellPct || '70';
    const msg = !u.canShop
      ? u.hero === 'leif'
        ? 'Shop at your Nexus fountain, or leave combat for 4s to use Living Forge.'
        : 'Shop at your Nexus fountain or while defeated.'
      : this.slot >= 0
        ? forgeOnly
          ? 'Return to your Nexus fountain to sell items.'
          : `Sell for ${sellPct}% of the full price.`
        : blocked
          ? forgeOnly && gear[i].tier === 'consumable'
            ? 'Living Forge cannot craft consumables away from base.'
            : forgeOnly
              ? 'Return to your Nexus fountain to sell items.'
              : 'Select an inventory item to sell.'
          : u.gold < cost
            ? 'Need ' + (cost - u.gold) + ' more gold'
            : forgeOnly
              ? 'Living Forge: craft non-consumable items anywhere out of combat.'
              : 'Right-click an item to buy directly. Hotkeys 1–6 use actives/potions.';
    if (hint.textContent !== msg) hint.textContent = msg;
  }
}
