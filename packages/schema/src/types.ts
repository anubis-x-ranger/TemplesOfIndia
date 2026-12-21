// TypeScript mirror of temple.schema.json. Keep the two in step; the schema test checks the sample records against both.

export type Style =
  | 'nagara' | 'dravida' | 'vesara' | 'kalinga' | 'maru-gurjara' | 'hoysala'
  | 'kerala' | 'himalayan' | 'bengal' | 'kashmiri' | 'rock-cut' | 'other';

export type Religion = 'hindu' | 'jain' | 'buddhist';

export type Facing =
  | 'north' | 'northeast' | 'east' | 'southeast' | 'south' | 'southwest' | 'west' | 'northwest';

export type Protection = 'asi-national' | 'state' | 'unesco-whs' | 'unesco-tentative';

export interface Source {
  title: string;
  url?: string;
  accessed?: string;
  supports?: string[];
}

export interface Credit {
  name: string;
  role: string;
  url?: string;
}

export interface Model {
  id: string;
  status: 'planned' | 'captured' | 'processing' | 'published';
  authenticity: 'captured' | 'restored' | 'reconstructed';
  tier?: 'bronze' | 'silver' | 'gold';
  accuracy_cm?: number;
  licence: 'CC0-1.0' | 'CC-BY-4.0' | 'CC-BY-SA-4.0';
  captured_on?: string;
  permission?: string;
  credits?: Credit[];
  manifest?: string;
}

export interface Temple {
  id: string;
  wikidata?: string;
  names: { en: string } & Record<string, string>;
  location: {
    lat: number;
    lon: number;
    elevation_m?: number;
    place?: string;
    state: string;
    utc_offset_minutes?: number;
  };
  built: {
    from: number;
    to?: number;
    label: string;
    dynasty?: string;
    patron?: string;
  };
  style?: Style;
  religion: Religion;
  deity?: string;
  facing?: Facing;
  materials?: string[];
  protection?: Protection[];
  living_temple?: boolean;
  capture_restrictions?: string[];
  models?: Model[];
  sources?: Source[];
  review: { status: 'draft' | 'reviewed'; notes?: string };
}

/** Indian Standard Time, the default offset for every temple in scope. */
export const IST_OFFSET_MINUTES = 330;

/** The catalogue's inclusion cutoff: main surviving fabric begun on or before this year (CE). */
export const CUTOFF_YEAR = 1600;
