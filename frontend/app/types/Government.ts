export type Government = {
  id: number;
  slug: string;
  name: string;
  start_date: string;
  end_date: string | null;
  is_current: boolean;
  start_date_formatted: string;
  end_date_formatted: string | null;
  member_count: string;
};
