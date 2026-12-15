const searches = new Map([
  ['general', 'veterinary clinic'], ['emergency', 'emergency veterinary hospital'],
  ['exotic', 'avian or reptile exotic animal veterinarian']
]);
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { type, place, lat, lng, language } = req.body ?? {};
  const category = searches.get(type);
  const gps = Number.isFinite(lat) && Math.abs(lat) <= 90 &&
    Number.isFinite(lng) && Math.abs(lng) <= 180;
  const area = typeof place === 'string' ? place.trim() : '';
  if (!category || area.length > 100 || (!area && !gps)) {
    return res.status(400).json({ error: 'Select a clinic type and location' });
  }
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) return res.status(503).json({ error: 'Clinic search unavailable' });
  const body = {
    textQuery: area ? category + ' near ' + area : category,
    pageSize: 3, rankPreference: 'DISTANCE', languageCode: language === 'es' ? 'es' : 'en'
  };
  if (!area) body.locationBias = { circle: { center: { latitude: lat, longitude: lng }, radius: 40000 } };
  try {
    const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json', 'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.nationalPhoneNumber,places.currentOpeningHours.openNow,places.googleMapsUri,places.location,places.attributions'
      },
      body: JSON.stringify(body), signal: AbortSignal.timeout(6000)
    });
    if (!response.ok) {
      const details = await response.json().catch(() => ({}));
      const reason = details.error?.details?.find(item => item.reason)?.reason;
      const reasons = ['SERVICE_DISABLED', 'BILLING_DISABLED', 'API_KEY_INVALID', 'API_KEY_SERVICE_BLOCKED', 'API_KEY_HTTP_REFERRER_BLOCKED', 'API_KEY_IP_ADDRESS_BLOCKED'];
      return res.status(502).json({
        error: 'Clinic search unavailable',
        reason: reasons.includes(reason) ? reason : (details.error?.status ?? 'UPSTREAM_ERROR')
      });
    }
    const data = await response.json();
    const clinics = (data.places ?? []).map(p => ({
      name: p.displayName?.text, address: p.formattedAddress, phone: p.nationalPhoneNumber,
      open: p.currentOpeningHours?.openNow, maps: p.googleMapsUri, location: p.location,
      attributions: p.attributions
    }));
    return res.status(200).json({ clinics });
  } catch {
    return res.status(502).json({ error: 'Clinic search unavailable' });
  }
};