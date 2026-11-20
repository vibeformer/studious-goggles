import { render } from 'preact';
import { brand } from '../config/brand';

function Placeholder() {
  return (
    <main>
      <h1>{brand.productName}</h1>
      <p>{brand.tagline}</p>
    </main>
  );
}

const root = document.getElementById('app');
if (root) render(<Placeholder />, root);
