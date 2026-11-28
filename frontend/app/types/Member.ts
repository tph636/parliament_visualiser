export type Member = {
  person_id: number;
  firstname: string;
  lastname: string;
  minister: boolean;
  party: string;
  party_color: string;
  image: string;
  seat_number: number | null;
  present_at_start?: boolean;
  valihuuto_count: number;
  speech_count: number;
  birth_year: number;
  parliament_group: string;
};