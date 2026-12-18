const env = import.meta.env

const DEFAULT_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

export const TILE_URL: string =
  (env.VITE_TILE_URL as string | undefined) ?? DEFAULT_TILE_URL

export const TILE_ATTRIBUTION: string =
  (env.VITE_TILE_ATTRIBUTION as string | undefined) ??
  (TILE_URL.includes('maptiler')
    ? '&copy; <a href="https://www.maptiler.com/copyright/">MapTiler</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors')

export const NOMINATIM_URL: string =
  (env.VITE_NOMINATIM_URL as string | undefined) ?? 'https://nominatim.openstreetmap.org/reverse'
