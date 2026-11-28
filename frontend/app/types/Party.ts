export type Party = {
  party: string;
  party_color: string;
  total_valihuudot?: number;
  total_speeches?: number;
  member_count: number;
};

// One cell of the party-vs-party interjection matrix: how many välihuudot
// shouter_party's members shouted over target_party's members' speeches.
export type PartyPair = {
  shouter_party: string;
  shouter_party_color: string;
  target_party: string;
  target_party_color: string;
  count: number;
};

