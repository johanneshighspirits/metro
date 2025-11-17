import React from 'react';
import { getMetroRealTime } from '../../lib/getMetroRealTime';
import Metro from '../../components/Metro';

export default async function Page() {
  const data = await getMetroRealTime();

  return (
    <main>
      {/* The <Metro> component is a client component that will hydrate on the client */}
      <Metro data={data} />
    </main>
  );
}
