export type SvgAsset = {
  type: "svg";
  name: string;
  svg: string;
};

export type RasterAsset = {
  type: "raster";
  name: string;
  dataUrl: string;
  width: number;
  height: number;
};

export type Asset = SvgAsset | RasterAsset;

export type ButtonDoc = {
  id: string;
  groupId: string;
  /** nom de l'icône, partagé par toutes ses déclinaisons */
  name: string;
  /** nom de la déclinaison (Light, Dark…) ; "" pour aucune */
  variant: string;
  createdAt: string;
  updatedAt: string;
  /** null = fond transparent */
  background: string | null;
  /** côté du cadre de l'icône, fraction du bouton (0.12–1) */
  scale: number;
  /** centre de l'icône, fraction du bouton */
  x: number;
  y: number;
  snap: boolean;
  /** rotation de l'icône en degrés */
  rotation: number;
  flipX: boolean;
  flipY: boolean;
  /** épaisseur de trait imposée (icônes au trait) ; null = celle du SVG */
  strokeWidth: number | null;
  /** empreinte du dernier PNG enregistré dans export/ */
  exportSig?: string;
  /** marge utilisée par l'alignement et le magnétisme */
  margin: number;
  /** aplat de couleur pour une image matricielle ; null = image d'origine */
  solid: string | null;
  /** couleur d'origine normalisée → couleur affichée */
  colorMap: Record<string, string>;
  asset: Asset;
};

export type LibraryFile = {
  version: 1;
  buttons: ButtonDoc[];
  /** réglages de l'application (et valeurs par défaut des nouvelles icônes) */
  prefs?: Record<string, unknown>;
};

export const EXPORT_SIZES = [288, 144, 72] as const;
export type ExportSize = (typeof EXPORT_SIZES)[number];
