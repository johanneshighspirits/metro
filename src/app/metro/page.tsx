import dynamic from 'next/dynamic';
import React from 'react';
import { getMetroRealTime } from '../../lib/getMetroRealTime';

const Metro2 = dynamic(() => import('@/components/Metro2'), {
  ssr: !!false,
});

export default async function Page() {
  const data = await getMetroRealTime();

  return (
    <main>
      {/* The <Metro> component is a client component that will hydrate on the client */}
      <Metro2 data={data} />
    </main>
  );
}
