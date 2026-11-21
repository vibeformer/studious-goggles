import { imageUrl } from '../../content/loader';
import type { Image } from '../../content/schema';

/** A self-hosted public-domain artwork with its alt text and a visible credit line. */
export function LessonImage({ image }: { image: Image }) {
  const { title, artist, date, license, commonsUrl } = image.credit;
  return (
    <figure class="artwork" data-testid="artwork">
      <img class="artwork__img" src={imageUrl(image.file)} alt={image.alt} loading="lazy" decoding="async" />
      <figcaption class="artwork__credit">
        <cite>{title}</cite>, {artist}, {date}. {license}.{' '}
        <a href={commonsUrl} target="_blank" rel="noopener noreferrer">
          File page on Wikimedia Commons <span class="sr-only">(opens in a new tab)</span>
        </a>
      </figcaption>
    </figure>
  );
}
