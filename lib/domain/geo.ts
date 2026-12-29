export type GeoPoint = { readonly latitude: number; readonly longitude: number }
export type MapView = GeoPoint & { readonly zoom: number }
export type ViewportBounds = { readonly southWest: GeoPoint; readonly northEast: GeoPoint }
