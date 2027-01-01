import type { HeroId } from '../game/heroes';

// Vite fingerprints the files and resolves the deployment base path.
export const heroArt: Record<HeroId, { model: string; lobbyModel: string; portrait: string }> = {
  fee: {
    model: new URL('../../assets/heroes/Fee/Fee_lowpoly_animated.glb', import.meta.url).href,
    lobbyModel: new URL('../../assets/heroes/Fee/Fee_model.glb', import.meta.url).href,
    portrait: new URL('../../assets/heroes/Fee/portrait.webp', import.meta.url).href,
  },
  lancelot: {
    model: new URL('../../assets/heroes/Lancelot/Lancelot_lowpoly_animated.glb', import.meta.url)
      .href,
    lobbyModel: new URL('../../assets/heroes/Lancelot/Lancelot_model.glb', import.meta.url).href,
    portrait: new URL('../../assets/heroes/Lancelot/portrait.webp', import.meta.url).href,
  },
  azura: {
    model: new URL('../../assets/heroes/Azura/Azura_lowpoly_animated.glb', import.meta.url).href,
    lobbyModel: new URL('../../assets/heroes/Azura/Azura_model.glb', import.meta.url).href,
    portrait: new URL('../../assets/heroes/Azura/portrait.webp', import.meta.url).href,
  },
  masamune: {
    model: new URL('../../assets/heroes/Masamune/Masamune_lowpoly_animated.glb', import.meta.url)
      .href,
    lobbyModel: new URL('../../assets/heroes/Masamune/Masamune_model.glb', import.meta.url).href,
    portrait: new URL('../../assets/heroes/Masamune/portrait.webp', import.meta.url).href,
  },
  efrigid: {
    model: new URL('../../assets/heroes/Efrigid/Efrigid_lowpoly_animated.glb', import.meta.url)
      .href,
    lobbyModel: new URL('../../assets/heroes/Efrigid/Efrigid_model.glb', import.meta.url).href,
    portrait: new URL('../../assets/heroes/Efrigid/portrait.webp', import.meta.url).href,
  },
};
