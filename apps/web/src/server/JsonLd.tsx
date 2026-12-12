import { headers } from 'next/headers';
import { seoFor } from './site';

/** بيانات منظّمة (schema.org) للصفحة. `<` يُهرَّب حتى لا يغلق نص منتج وسم script. */
export async function JsonLd({ path }: { path: string }) {
  const { jsonLd } = await seoFor(path);
  if (!jsonLd.length) return null;
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <>
      {jsonLd.map((data, i) => (
        <script
          key={i}
          type="application/ld+json"
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
        />
      ))}
    </>
  );
}
