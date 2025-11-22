import { readFile } from 'fs/promises';
import { NextResponse } from 'next/server';
import path from 'path';

export const GET = async () => {
  const shapesContent = await readFile(
    path.resolve('./src/app/api/metro/shapes/_mock/metro-shapes.json'),
    {
      encoding: 'utf8',
    }
  );
  const shapes = JSON.parse(shapesContent);
  return NextResponse.json(shapes);
};
