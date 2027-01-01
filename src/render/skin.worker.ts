import { fitLobbyModel, type FitRequest } from './skin';

self.onmessage = ({ data }: MessageEvent<FitRequest>) => {
  const skins = fitLobbyModel(data);
  self.postMessage(skins, { transfer: skins.flatMap((s) => [s.joints.buffer, s.weights.buffer]) });
};
