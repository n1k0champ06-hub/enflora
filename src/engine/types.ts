export type FlowerRole = 'focal' | 'secondary' | 'filler' | 'greenery' | 'backing';

export type FlowerView = 'toward' | 'threequarter' | 'side' | 'away';

export interface StemAsset {
  id: string;
  variety: string;
  colour: string;
  role: FlowerRole;
  view: FlowerView;
  file: string;
  thumbFile: string;
  bloomFile?: string;
  width: number;
  height: number;
  stemBase: [number, number];
  head: [number, number, number];
  span?: number;
  angle: number;
  hex: string;
}

export interface ContainerSpec {
  id: string;
  kind: 'wrap' | 'vase';
  back: string;
  front: string;
  width: number;
  height: number;
  binding: [number, number];
  openingLeft: number;
  openingRight: number;
  openingPerDomeRadius: number | null;
  realWidthCm: number | null;
  rimLowest: number;
  rimHighest: number;
  interior: [number, number][];
  isSeeThrough: boolean;
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface CatalogProduct {
  key: string;
  variety: string;
  colour: string;
  name: string;
  nameVi: string;
  varietyVi: string;
  colourVi: string;
  role: Exclude<FlowerRole, 'backing'>;
  priceVnd: number;
  stock: number;
  hex: string;
  thumb: string;
  views: StemAsset[];
}

export interface PickItem {
  uid: number;
  product: string;
  dx?: number;
  dy?: number;
  spin?: number;
}

export interface RibbonSpec {
  id: string;
  color: string;
  shade: string;
  sheen: string;
  velvet?: boolean;
}

export interface BouquetSceneInput {
  picks: PickItem[];
  productsByKey: Map<string, CatalogProduct>;
  greeneryPool: StemAsset[];
  seed: number;
  autoGreenery: boolean;
  container: ContainerSpec;
  sizeCap: number;
  ribbon?: RibbonSpec | null;
}

export interface BouquetGeometry {
  cx: number;
  cy: number;
  radius: number;
}

export interface PlacedStem {
  uid: number;
  asset: StemAsset;
  defaultAsset: StemAsset;
  views: StemAsset[];
  role: FlowerRole;
  userPick: boolean;
  x: number;
  y: number;
  baseDomeX: number;
  baseDomeY: number;
  dx: number;
  dy: number;
  rotation: number;
  jitterRot: number;
  strut: number;
  scale: number;
  bloomDiameter: number;
  scaleJitter: number;
  z: number;
  flip: boolean;
  randFlip: boolean;
  bloomSpin: number;
  baseX: number;
  baseY: number;
}

export interface BouquetScene {
  placements: PlacedStem[];
  geometry: BouquetGeometry;
  container: ContainerSpec;
  fill: number;
  ribbon: RibbonSpec | null;
}
