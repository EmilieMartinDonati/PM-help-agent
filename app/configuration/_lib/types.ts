/**
 * Shapes used by the Configuration form.
 *
 * In SQL, `Modules.features` holds references (ids) to rows of the `Features`
 * collection. The form works on the *populated* version: each module carries
 * its full feature objects, so the product owner can edit them inline.
 */

/** Criticity level, from 1 (low) to 10 (critical). */
export type Criticity = number;

/** ISO date string, `YYYY-MM-DD` (what `<input type="date">` uses). */
export type IsoDate = string;

export interface Feature {
  id: string;
  name: string;
  description: string;
  criticity: Criticity;
  lastUpdateDate: IsoDate;
}

export interface Module {
  id: string;
  name: string;
  description: string;
  features: Feature[];
  criticity: Criticity;
  lastUpdateDate: IsoDate;
}

export interface ConfigurationFormValues {
  modules: Module[];
}

export const MIN_CRITICITY = 1;
export const MAX_CRITICITY = 10;
