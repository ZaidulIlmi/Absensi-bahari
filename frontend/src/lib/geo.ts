// F-10 (SB9-F-01, SB9-NF-01): jarak haversine di perangkat untuk menampilkan hasil cek lokasi
// seketika. Server menghitung ulang dengan rumus yang sama (backend/app/services/geo.py) dan
// keputusan akhir ada di server.
const EARTH_RADIUS_M = 6_371_008.8;
const rad = (deg: number) => (deg * Math.PI) / 180;

export function distanceM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dPhi = rad(lat2 - lat1);
  const dLambda = rad(lon2 - lon1);
  const a = Math.sin(dPhi / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLambda / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}
