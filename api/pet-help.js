const topics = new Map([
  ['appetite', 'sudden loss of appetite'],
  ['mood', 'sudden changes in mood or behavior'],
  ['energy', 'loss of energy'],
  ['vomiting', 'vomiting']
]);
const observations = [
  'when the change started and how often you noticed it',
  'whether eating, drinking, and bathroom habits changed',
  'any recent changes to food or routine'
];

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const topic = topics.get(req.query.topic);
  if (!topic || Object.keys(req.query).length !== 1) {
    return res.status(400).json({ error: 'Choose a supported topic' });
  }
  const key = process.env.OPENAI_API_KEY;
  if (!key) return res.status(503).json({ error: 'Help service unavailable' });

  try {
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-4.1-mini',
        store: false,
        max_output_tokens: 24,
        instructions: 'Select one observation to mention to a veterinarian. Return only its zero-based index. Never diagnose or recommend treatment.',
        input: 'Topic: ' + topic + '\n' + observations.map((item, index) => index + ': ' + item).join('\n')
      }),
      signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) return res.status(503).json({ error: 'Help service unavailable' });
    const result = await response.json();
    const choice = result.output?.flatMap(item => item.content ?? [])
      .find(item => item.type === 'output_text')?.text?.trim();
    if (!/^[012]$/.test(choice ?? '')) {
      return res.status(503).json({ error: 'Help service unavailable' });
    }
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    return res.status(200).json({ observation: Number(choice) });
  } catch {
    return res.status(503).json({ error: 'Help service unavailable' });
  }
};