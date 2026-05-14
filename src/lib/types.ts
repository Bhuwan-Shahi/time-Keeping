export type CP = {
  id: string;
  name: string;
  kmMark?: string;
  expectedGap?: string;
  marshalToken: string;
};

export type Racer = {
  bib_number: string;
  first_name: string;
  last_name: string;
  category: string;
  team?: string;
  emergency_phone: string;
  gender?: string;
  dns: boolean;
  notes?: string;
  imported_at: string;
};

export type Split = {
  id: number;
  bib_number: string;
  cp_id: string;
  cp_name: string;
  server_timestamp: string;
  device_timestamp?: string;
  is_offline_sync: boolean;
  marshal_id: string;
  notes?: string;
  is_deleted: boolean;
  original_bib?: string;
};

export type Bootstrap = {
  raceName: string;
  cps: CP[];
  racers: Racer[];
  splits: Split[];
  audits: unknown[];
};
