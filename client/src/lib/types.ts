export interface AuthorSummary {
  id: string
  display_name: string
  verified: boolean
}

export interface CategorySummary {
  id: string
  name: string
  slug: string
}

export interface Book {
  id: string
  title: string
  slug: string
  description: string
  cover_path: string | null
  file_format: 'pdf' | 'epub' | null
  language: string
  pages: number | null
  is_premium: boolean
  price_cents: number
  currency: string
  view_count: number
  is_featured: boolean
  license_type: string
  copyright_notice: string
  created_at: string
  published_on: string | null
  author: AuthorSummary | null
  category: CategorySummary | null
}

export interface CategoryWithCount extends CategorySummary {
  description: string | null
  count: number
}

export interface AuthorWithCount {
  id: string
  display_name: string
  bio: string | null
  photo_url: string | null
  verified: boolean
  count: number
}

export type SortMode = 'latest' | 'popular'
export type AccessFilter = 'free' | 'premium'

export interface BookQuery {
  q?: string
  categorySlug?: string
  language?: string
  access?: AccessFilter
  sort?: SortMode
  page?: number
  pageSize?: number
  authorId?: string
  featuredOnly?: boolean
}
