// 영상 파일(/videos/*)만 거쳐 가는 작은 Worker.
// 아이폰 Safari는 영상을 '부분 요청(Range)'으로 받는데, 정적 파일 서버가 206 대신 200(전체 파일)으로
// 답하면 영상을 재생하지 않음. 여기서 요청한 구간만 잘라 206으로 돌려줌.
// 나머지 페이지 · 이미지는 이 코드를 거치지 않고 dist/ 정적 파일이 바로 나감 (wrangler.jsonc run_worker_first).

export default {
  async fetch(request, env) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }

    // 조건부 · 구간 헤더 없이 원본 파일 전체를 받아옴
    const asset = await env.ASSETS.fetch(new Request(request.url, { method: 'GET' }));
    if (!asset.ok) return asset;

    const body = await asset.arrayBuffer();
    const size = body.byteLength;
    const headers = new Headers(asset.headers);
    headers.set('Accept-Ranges', 'bytes');
    headers.delete('Content-Range');

    const range = request.headers.get('Range');
    const m = range && /^bytes=(\d*)-(\d*)$/.exec(range.trim());

    if (!m || (m[1] === '' && m[2] === '')) {
      headers.set('Content-Length', String(size));
      return new Response(request.method === 'HEAD' ? null : body, { status: 200, headers });
    }

    let start, end;
    if (m[1] === '') {
      // bytes=-500 : 마지막 500바이트
      start = Math.max(0, size - Number(m[2]));
      end = size - 1;
    } else {
      start = Number(m[1]);
      end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
    }

    if (start >= size || start > end) {
      headers.set('Content-Range', `bytes */${size}`);
      headers.delete('Content-Length');
      return new Response(null, { status: 416, headers });
    }

    headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
    headers.set('Content-Length', String(end - start + 1));
    return new Response(request.method === 'HEAD' ? null : body.slice(start, end + 1), { status: 206, headers });
  },
};
