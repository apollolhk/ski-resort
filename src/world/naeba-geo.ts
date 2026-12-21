type Geo = { lat: number; lng: number };
export function createNaebaFrame(summitOrigin: Geo, hotelBase: Geo, baseElevationM = 900) {
  const north = (Math.PI * 6378137) / 180;
  const east = north * Math.cos(((summitOrigin.lat + hotelBase.lat) * Math.PI) / 360);
  const bearing = Math.atan2(
    (hotelBase.lng - summitOrigin.lng) * east,
    (hotelBase.lat - summitOrigin.lat) * north,
  );
  return {
    summitOrigin,
    hotelBase,
    baseElevationM,
    east,
    north,
    sin: Math.sin(bearing),
    cos: Math.cos(bearing),
  };
}
type Frame = ReturnType<typeof createNaebaFrame>;
export function latLngToGameXZ(f: Frame, pt: Geo) {
  const e = (pt.lng - f.summitOrigin.lng) * f.east,
    n = (pt.lat - f.summitOrigin.lat) * f.north;
  return { x: n * f.sin - e * f.cos, z: e * f.sin + n * f.cos };
}
export function gameXZToLatLng(f: Frame, x: number, z: number) {
  return {
    lat: f.summitOrigin.lat + (x * f.sin + z * f.cos) / f.north,
    lng: f.summitOrigin.lng + (z * f.sin - x * f.cos) / f.east,
  };
}
