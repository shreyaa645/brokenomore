// Web Share Target handler for BrokeNoMore PWA
// Intercepts POST /share-target from GPay, PhonePe, Paytm, Blinkit, or Zomato share sheets,
// stashes the shared image/text in Cache Storage, and redirects into the app receipt scanner.
const SHARE_CACHE_NAME = 'brokenomore-share-target-v1';

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === 'POST' && url.pathname === '/share-target') {
    event.respondWith(
      (async () => {
        try {
          const formData = await event.request.formData();
          const receiptFile = formData.get('receipt');
          const sharedText = formData.get('text') || formData.get('title') || '';
          const cache = await caches.open(SHARE_CACHE_NAME);

          if (receiptFile && typeof receiptFile !== 'string') {
            const headers = new Headers({
              'Content-Type': receiptFile.type || 'image/jpeg',
              'X-File-Name': encodeURIComponent(receiptFile.name || 'shared-receipt.jpg'),
            });
            await cache.put('/shared-receipt-payload', new Response(receiptFile, { headers }));
            return Response.redirect('/?share_target=receipt', 303);
          }

          if (typeof sharedText === 'string' && sharedText.trim()) {
            await cache.put(
              '/shared-text-payload',
              new Response(sharedText.trim(), {
                headers: { 'Content-Type': 'text/plain; charset=utf-8' },
              })
            );
            return Response.redirect('/?share_target=text', 303);
          }
        } catch (err) {
          // Fall back cleanly to opening AI Drop
        }
        return Response.redirect('/?share_target=open', 303);
      })()
    );
  }
});
