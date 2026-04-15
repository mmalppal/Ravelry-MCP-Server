// ──────────────────────────────────────────────────────────────────────────────
// Shared sub-objects
// ──────────────────────────────────────────────────────────────────────────────
export interface Photo {
  id: number;
  sort_order?: number;
  x_offset?: number;
  y_offset?: number;
  square_url?: string;
  small_url?: string;
  medium_url?: string;
  large_url?: string;
  thumbnail_url?: string;
  copyright_holder?: string;
}

export interface YarnWeight {
  id: number;
  name: string;
  ply?: string;
  wpi?: string;
}

export interface Craft {
  id: number;
  name: string;
  permalink?: string;
}

export interface UserSmall {
  id: number;
  username: string;
  small_photo_url?: string;
}

// ──────────────────────────────────────────────────────────────────────────────
// Pattern
// ──────────────────────────────────────────────────────────────────────────────
export interface PatternSummary {
  id: number;
  name: string;
  permalink: string;
  free: boolean;
  downloadable?: boolean;
  favorites_count?: number;
  projects_count?: number;
  queued_projects_count?: number;
  rating_average?: number;
  rating_count?: number;
  difficulty_average?: number;
  yardage?: number;
  yardage_max?: number;
  price?: string;
  currency?: string;
  currency_symbol?: string;
  published?: string;
  gauge?: string;
  sizes_available?: string;
  yarn_weight?: YarnWeight;
  yarn_weight_description?: string;
  craft?: Craft;
  first_photo?: Photo;
  designer?: { id: number; name: string; permalink?: string };
  personal_attributes?: Record<string, unknown>;
}

export interface PatternDetail extends PatternSummary {
  url?: string;
  notes?: string;
  notes_html?: string;
  gauge_description?: string;
  gauge_divisor?: number;
  gauge_pattern?: string;
  gauge_repeats?: string;
  row_gauge?: string;
  difficulty_count?: number;
  comments_count?: number;
  pdf_url?: string;
  pdf_in_library?: boolean;
  yardage_description?: string;
  pattern_categories?: Array<{ id: number; name: string; permalink?: string }>;
  pattern_needle_sizes?: Array<{ id: number; us?: string; metric?: number; name?: string }>;
  pattern_attributes?: Array<{ id: number; permalink: string }>;
  pattern_author?: { id: number; name: string; permalink?: string };
  pattern_sources?: Array<{ id: number; name: string; url?: string; shelf_id?: number }>;
  photos?: Photo[];
  packs?: Pack[];
  printings?: Array<{ name?: string; publisher?: string; publisher_url?: string }>;
  download_location?: { url?: string };
  product_id?: number;
  created_at?: string;
}

// ──────────────────────────────────────────────────────────────────────────────
// Project
// ──────────────────────────────────────────────────────────────────────────────
export interface Project {
  id: number;
  name: string;
  permalink: string;
  status?: { id: number; name: string };
  completed?: string;
  completed_day_set?: boolean;
  started?: string;
  started_day_set?: boolean;
  created_at?: string;
  updated_at?: string;
  craft_id?: number;
  craft_name?: string;
  progress?: number;
  rating?: number;
  gauge?: number;
  gauge_divisor?: number;
  gauge_pattern?: string;
  gauge_repeats?: number;
  row_gauge?: number;
  ends_per_inch?: number;
  picks_per_inch?: number;
  size?: string;
  made_for?: string;
  made_for_user_id?: number;
  notes?: string;
  notes_html?: string;
  tag_names?: string[];
  favorites_count?: number;
  comments_count?: number;
  photos_count?: number;
  pattern_id?: number;
  pattern_name?: string;
  pattern?: { id: number; name: string; permalink: string };
  first_photo?: Photo;
  photos?: Photo[];
  user?: UserSmall;
  packs?: Pack[];
  personal_attributes?: Record<string, unknown>;
  links?: Record<string, string>;
}

// ──────────────────────────────────────────────────────────────────────────────
// Queue
// ──────────────────────────────────────────────────────────────────────────────
export interface QueueEntry {
  id: number;
  name?: string;
  sort_order?: number;
  tag_names?: string[];
  created_at?: string;
  best_photo?: Photo;
  pattern?: { id: number; name: string; permalink: string };
  personal_attributes?: Record<string, unknown>;
}

// ──────────────────────────────────────────────────────────────────────────────
// Stash
// ──────────────────────────────────────────────────────────────────────────────
export interface StashEntry {
  id: number;
  name: string;
  permalink?: string;
  color_family_name?: string;
  colorway_name?: string;
  color?: string;
  dye_lot?: string;
  location?: string;
  handspun?: boolean;
  has_photo?: boolean;
  skeins?: number;
  grams?: number;
  yards?: number;
  long_yarn_weight_name?: string;
  stash_status?: { id: number; name: string };
  personal_yarn_weight?: YarnWeight;
  tag_names?: string[];
  notes?: string;
  favorites_count?: number;
  comments_count?: number;
  created_at?: string;
  updated_at?: string;
  first_photo?: Photo;
  photos?: Photo[];
  yarn?: {
    id: number;
    name: string;
    permalink: string;
    yarn_company?: { id: number; name: string };
    yarn_company_name?: string;
  };
  user?: UserSmall;
  packs?: Pack[];
}

// ──────────────────────────────────────────────────────────────────────────────
// Pack
// ──────────────────────────────────────────────────────────────────────────────
export interface Pack {
  id?: number;
  stash_id?: number;
  project_id?: number;
  yarn_id?: number;
  personal_name?: string;
  colorway?: string;
  color_family_id?: string;
  dye_lot?: string;
  skeins?: string | number;
  shop_id?: number;
  shop_name?: string;
  grams_per_skein?: number;
  meters_per_skein?: number;
  ounces_per_skein?: number;
  total_grams?: number;
  total_meters?: number;
  total_ounces?: number;
  total_yards?: number;
}

// ──────────────────────────────────────────────────────────────────────────────
// Yarn
// ──────────────────────────────────────────────────────────────────────────────
export interface YarnSummary {
  id: number;
  name: string;
  permalink: string;
  yarn_company?: { id: number; name: string };
  yarn_company_name?: string;
  yarn_weight?: YarnWeight;
  certified_organic?: boolean;
  organic?: boolean;
  discontinued?: boolean;
  machine_washable?: boolean;
  grams?: number;
  yardage?: number;
  gauge_divisor?: number;
  min_gauge?: number;
  max_gauge?: number;
  wpi?: number;
  texture?: string;
  thread_size?: string;
  rating_average?: number;
  rating_count?: number;
  rating_total?: number;
  projects_count?: number;
  personal_attributes?: Record<string, unknown>;
  first_photo?: Photo;
}

export interface YarnDetail extends YarnSummary {
  stash_count?: number;
  min_yardage?: number;
  max_yardage?: number;
  notes?: string;
  notes_html?: string;
  min_needle_size?: number;
  max_needle_size?: number;
  min_hook_size?: number;
  max_hook_size?: number;
  yarn_fibers?: Array<{ percentage?: number; fiber_type: { id: number; name: string; permalink?: string } }>;
  yarn_attributes?: Array<{ id: number; permalink: string; description?: string }>;
  yarn_provenance?: { id: number; name: string };
  photos?: Photo[];
}

// ──────────────────────────────────────────────────────────────────────────────
// Favorites
// ──────────────────────────────────────────────────────────────────────────────
export interface FavoriteEntry {
  id: number;
  type: string;
  tag_names?: string[];
  created_at?: string;
  favorited?: { id: number; name: string; permalink: string };
}

// ──────────────────────────────────────────────────────────────────────────────
// Paginator
// ──────────────────────────────────────────────────────────────────────────────
export interface Paginator {
  page: number;
  page_size: number;
  results: number;
  last_page: number;
}
