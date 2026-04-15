export interface PatternSummary {
  id: number; name: string; permalink: string; free: boolean;
  designer?: { id: number; name: string };
}
export interface PatternDetail {
  id: number; name: string; permalink: string; free: boolean;
  price?: string; currency_symbol?: string; yardage?: number; yardage_max?: number;
  sizes_available?: string; gauge?: string; difficulty_average?: number;
  rating_average?: number; rating_count?: number; favorites_count?: number;
  projects_count?: number; queued_projects_count?: number; pdf_url?: string;
  url?: string; published?: string;
  designer?: { id: number; name: string; permalink: string };
  craft?: { id: number; name: string };
  pattern_categories?: Array<{ id: number; name: string }>;
  yarn_weight?: { id: number; name: string; ply: string };
  pattern_needle_sizes?: Array<{ id: number; us?: string; metric?: number }>;
  photos?: Array<{ id: number; small_url?: string }>;
  pattern_sources?: Array<{ id: number; name: string; url?: string }>;
}
export interface Project {
  id: number; name: string; permalink: string;
  status?: { id: number; name: string }; completed?: string; started?: string;
  progress?: number; pattern?: { id: number; name: string; permalink: string };
  photos?: Array<{ id: number; small_url?: string }>;
  made_for?: string; size?: string; tag_names?: string[];
}
export interface QueueEntry {
  id: number; name?: string; sort_order?: number;
  best_photo?: { id: number; small_url?: string };
  pattern?: { id: number; name: string; permalink: string };
}
export interface StashEntry {
  id: number; name: string;
  yarn?: { id: number; name: string; permalink: string; yarn_company?: { id: number; name: string } };
  color_family_name?: string; color?: string; skeins?: number;
  grams?: number; yards?: number; stash_status?: { id: number; name: string };
  notes?: string; photos?: Array<{ id: number; small_url?: string }>;
}
export interface YarnSummary {
  id: number; name: string; permalink: string;
  yarn_company?: { id: number; name: string };
  yarn_weight?: { id: number; name: string };
  rating_average?: number; projects_count?: number;
}
export interface YarnDetail {
  id: number; name: string; permalink: string;
  yarn_company?: { id: number; name: string };
  yarn_weight?: { id: number; name: string };
  rating_average?: number; rating_count?: number;
  projects_count?: number; stash_count?: number;
  grams?: number; min_yardage?: number; max_yardage?: number;
  discontinued?: boolean;
  yarn_fibers?: Array<{ percentage?: number; fiber_type: { id: number; name: string } }>;
  photos?: Array<{ id: number; small_url?: string }>;
}
export interface FavoriteEntry {
  id: number; type: string;
  favorited?: { id: number; name: string; permalink: string };
  created_at?: string; tag_names?: string[];
}
export interface Paginator {
  page: number; page_size: number; results: number; last_page: number;
}
