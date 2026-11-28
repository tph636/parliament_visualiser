export type Member = {
  person_id: number;
  firstname: string;
  lastname: string;
  minister: boolean;
  party: string;
  party_color: string;
  image: string;
  valihuuto_count: number;
  speech_count: number;
  birth_year: number;
  parliament_group: string;
  // Detail endpoint only
  in_government?: boolean;
  government_slugs?: string[];
};