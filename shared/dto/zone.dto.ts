export type ZoneDto = {
  id: string
  name: string
  description: string | null
  required_ppe: string[]
  is_active: boolean
  dedupe_group_key?: string | null
  created_at?: string
}
