import React from 'react';
import { Menu, LayoutGrid, Home, Heart, User } from 'lucide-react';
import { useStore } from '../context/StoreContext.tsx';
import { tr } from '../i18n.ts';

interface BottomNavProps {
  mobileMenuOpen: boolean;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
}

export function BottomNav({ mobileMenuOpen, onToggleMenu, onCloseMenu }: BottomNavProps) {
  const { route, navigate, wishlistIds, language } = useStore();

  const isHome = !mobileMenuOpen && route.page === 'home';
  const isShop = !mobileMenuOpen && (route.page === 'shop' || route.page === 'categories');
  const isWishlist = !mobileMenuOpen && route.page === 'account' && route.tab === 'wishlist';
  const isAccount = !mobileMenuOpen && route.page === 'account' && route.tab !== 'wishlist';

  const go = (action: () => void) => {
    onCloseMenu();
    action();
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <nav
      aria-label={tr(language, 'Bottom Navigation', 'নিচের নেভিগেশন মেনু')}
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#001E80]/95 backdrop-blur-md border-t border-white/18 shadow-[0_-4px_16px_rgba(12,22,42,0.28)]"
    >
      <div className="grid grid-cols-5 h-16 max-w-2xl mx-auto">
        <button
          type="button"
          onClick={onToggleMenu}
          className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
            mobileMenuOpen ? 'text-white' : 'text-[#CFD9EC] hover:text-white'
          }`}
          aria-expanded={mobileMenuOpen}
          aria-label={tr(language, 'Menu', 'মেনু')}
        >
          {mobileMenuOpen && (
            <span aria-hidden="true" className="absolute top-0 inset-x-4 h-0.5 bg-[#FF2A2A] rounded-b-full" />
          )}
          <Menu className="w-5 h-5" strokeWidth={mobileMenuOpen ? 2.4 : 2} />
          <span className={`text-[11.5px] leading-snug truncate max-w-full px-1 ${mobileMenuOpen ? 'font-bold' : 'font-semibold'}`}>
            {tr(language, 'Menu', 'মেনু')}
          </span>
        </button>

        <button
          type="button"
          onClick={() => go(() => navigate({ page: 'shop', filter: 'all' }))}
          className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
            isShop ? 'text-white' : 'text-[#CFD9EC] hover:text-white'
          }`}
          aria-current={isShop ? 'page' : undefined}
        >
          {isShop && (
            <span aria-hidden="true" className="absolute top-0 inset-x-4 h-0.5 bg-[#FF2A2A] rounded-b-full" />
          )}
          <LayoutGrid className="w-5 h-5" strokeWidth={isShop ? 2.4 : 2} />
          <span className={`text-[11.5px] leading-snug truncate max-w-full px-1 ${isShop ? 'font-bold' : 'font-semibold'}`}>
            {tr(language, 'Shop', 'শপ')}
          </span>
        </button>

        <button
          type="button"
          onClick={() => go(() => navigate({ page: 'home' }))}
          className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
            isHome ? 'text-white' : 'text-[#CFD9EC] hover:text-white'
          }`}
          aria-current={isHome ? 'page' : undefined}
        >
          {isHome && (
            <span aria-hidden="true" className="absolute top-0 inset-x-4 h-0.5 bg-[#FF2A2A] rounded-b-full" />
          )}
          <Home className="w-5 h-5" strokeWidth={isHome ? 2.4 : 2} />
          <span className={`text-[11.5px] leading-snug truncate max-w-full px-1 ${isHome ? 'font-bold' : 'font-semibold'}`}>
            {tr(language, 'Home', 'হোম')}
          </span>
        </button>

        <button
          type="button"
          onClick={() => go(() => navigate({ page: 'account', tab: 'wishlist' }))}
          className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
            isWishlist ? 'text-white' : 'text-[#CFD9EC] hover:text-white'
          }`}
          aria-current={isWishlist ? 'page' : undefined}
        >
          {isWishlist && (
            <span aria-hidden="true" className="absolute top-0 inset-x-4 h-0.5 bg-[#FF2A2A] rounded-b-full" />
          )}
          <span className="relative inline-flex">
            <Heart className={`w-5 h-5 ${isWishlist ? 'fill-white' : ''}`} strokeWidth={isWishlist ? 2.3 : 2} />
            <span className="absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 rounded-full bg-white text-[#001D7A] text-[10px] font-bold flex items-center justify-center tabular-nums ring-2 ring-[#001E80]">
              {wishlistIds.length > 99 ? '99+' : wishlistIds.length}
            </span>
          </span>
          <span className={`text-[11.5px] leading-snug truncate max-w-full px-1 ${isWishlist ? 'font-bold' : 'font-semibold'}`}>
            {tr(language, 'Wishlist', 'পছন্দ')}
          </span>
        </button>

        <button
          type="button"
          onClick={() => go(() => navigate({ page: 'account', tab: 'profile' }))}
          className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
            isAccount ? 'text-white' : 'text-[#CFD9EC] hover:text-white'
          }`}
          aria-current={isAccount ? 'page' : undefined}
        >
          {isAccount && (
            <span aria-hidden="true" className="absolute top-0 inset-x-4 h-0.5 bg-[#FF2A2A] rounded-b-full" />
          )}
          <User className="w-5 h-5" strokeWidth={isAccount ? 2.4 : 2} />
          <span className={`text-[11.5px] leading-snug truncate max-w-full px-1 ${isAccount ? 'font-bold' : 'font-semibold'}`}>
            {tr(language, 'Account', 'অ্যাকাউন্ট')}
          </span>
        </button>
      </div>
    </nav>
  );
}
