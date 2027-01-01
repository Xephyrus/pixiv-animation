const grid = document.getElementById('grid');

const isTouchUi =
  window.matchMedia('(pointer: coarse)').matches ||
  window.matchMedia('(max-width: 719px)').matches;

const lightboxOptions = {
  // Hash 在每次换页写 URL，移动端滑动时会抢主线程
  Hash: !isTouchUi,
  // 打开缩放动画在弱 GPU 上容易掉帧
  zoomEffect: !isTouchUi,
  Carousel: {
    preload: isTouchUi ? 1 : 2,
    friction: isTouchUi ? 0.16 : 0.12,
    Panzoom: {
      // 更高 friction = 滑动后更快贴合目标页，减少拖尾卡顿感
      decelFriction: isTouchUi ? 0.35 : 0.15,
    },
    Toolbar: {
      display: {
        left: ['counter'],
        middle: [],
        right: [
          'zoomIn',
          'zoomOut',
          'toggle1to1',
          'rotateCCW',
          'rotateCW',
          'autoplay',
          'fullscreen',
          'thumbs',
          'download',
          'close',
        ],
      },
    },
    // classic 缩略条会把整组图挂进 DOM，页数多时滑动很重
    Thumbs: isTouchUi ? false : { type: 'classic' },
    breakpoints: {
      '(max-width: 719px)': {
        Arrows: false,
        Thumbs: false,
        preload: 1,
        Toolbar: {
          display: {
            left: ['counter'],
            middle: [],
            right: ['download', 'close'],
          },
        },
      },
    },
  },
};

function bindLightbox() {
  const links = grid ? grid.querySelectorAll('a[data-fancybox]') : [];

  if (window.Fancybox) {
    if (typeof window.Fancybox.unbind === 'function') {
      window.Fancybox.unbind('[data-fancybox="gallery"]');
    }
    window.Fancybox.bind('[data-fancybox="gallery"]', lightboxOptions);
    // 灯箱接管后不再需要新标签页兜底
    for (const link of links) {
      link.removeAttribute('target');
      link.removeAttribute('rel');
    }
    return;
  }

  // CDN 未就绪时重试；始终失败则保留 target=_blank 直接打开原图
  let attempts = 0;
  const timer = setInterval(() => {
    attempts += 1;
    if (window.Fancybox) {
      clearInterval(timer);
      if (typeof window.Fancybox.unbind === 'function') {
        window.Fancybox.unbind('[data-fancybox="gallery"]');
      }
      window.Fancybox.bind('[data-fancybox="gallery"]', lightboxOptions);
      for (const link of links) {
        link.removeAttribute('target');
        link.removeAttribute('rel');
      }
      return;
    }
    if (attempts > 50) {
      clearInterval(timer);
    }
  }, 100);
}

bindLightbox();
