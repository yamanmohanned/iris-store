import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Providers } from '@/components/app/Providers';
import { badgeLabels } from '@/data/catalog';
import { ProductCard } from '@/components/store/ProductCard';
import { useCart } from '@/state/cart';
import { catalogData } from './fixtures';

function CartCount() {
  return <output data-testid="count">{useCart().count}</output>;
}

function renderCard(productId: string) {
  const data = catalogData();
  const product = data.products.find((p) => p.id === productId)!;
  return render(
    <Providers catalog={data} mobile={false}>
      <ProductCard product={product} />
      <CartCount />
    </Providers>,
  );
}

describe('ProductCard', () => {
  it('shows name, current and old price with the discount badge, and links to the product page', () => {
    renderCard('p1');
    expect(screen.getByRole('link', { name: 'p1' }).getAttribute('href')).toBe('/products/p1');
    expect(screen.getByText('17%')).toBeTruthy();
    expect(screen.getByText(/^خصم/)).toBeTruthy();
    expect(screen.getByText(/10[,٬.]?000/)).toBeTruthy();
  });

  it('adds to the cart from the card', async () => {
    renderCard('p1');
    await screen.findByTestId('count');
    fireEvent.click(screen.getByRole('button', { name: /أضيفي|أضف|السلة/ }));
    expect((await screen.findByTestId('count')).textContent).toBe('1');
  });

  it('a sold-out product is marked and cannot be added', async () => {
    renderCard('gone');
    expect(screen.getByText(badgeLabels.soldout)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'أبلغني عند التوفر' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /السلة/ })).toBeNull();
    expect(screen.getByTestId('count').textContent).toBe('0');
  });

  it('toggles the wishlist', () => {
    renderCard('p1');
    fireEvent.click(screen.getByRole('button', { name: 'إضافة للمفضلة' }));
    expect(screen.getByRole('button', { name: 'إزالة من المفضلة' })).toBeTruthy();
  });
});
