/* Ajustes de moldura do sistema (fora do bundle React).
   Mantido em arquivo próprio para permitir CSP com script-src 'self'. */
(function () {
  var hadFrame = false;
  var scheduled = false;

  function findFrame() {
    var frames = document.querySelectorAll('iframe');
    for (var i = 0; i < frames.length; i++) {
      var src = frames[i].getAttribute('src') || '';
      if (src.indexOf('/vinculos.html') !== -1) return frames[i];
    }
    return null;
  }

  function fit(frame) {
    if (!frame) return;
    var height = 0;
    try {
      var doc = frame.contentDocument;
      var layout = doc && doc.querySelector('.v-layout');
      if (layout) {
        height = Math.ceil(layout.getBoundingClientRect().height) + 12;
      } else if (doc) {
        height = doc.documentElement.scrollHeight;
      }
    } catch (error) {
      /* documento ainda não disponível */
    }
    frame.style.minHeight = '0px';
    frame.style.height = Math.max(480, height) + 'px';
  }

  function attach(frame) {
    if (!frame) return;
    var doc;
    try {
      doc = frame.contentDocument;
    } catch (error) {
      return;
    }
    if (!doc || !doc.body) return;

    if (frame.__bdaDoc === doc && frame.__bdaObserver) {
      fit(frame);
      return;
    }

    if (frame.__bdaObserver) frame.__bdaObserver.disconnect();

    if (typeof ResizeObserver !== 'undefined') {
      var observer = new ResizeObserver(function () {
        fit(frame);
      });
      observer.observe(doc.body);
      var layout = doc.querySelector('.v-layout');
      if (layout) observer.observe(layout);
      frame.__bdaObserver = observer;
    }

    frame.__bdaDoc = doc;
    fit(frame);
  }

  function revealActiveTab() {
    var active = document.querySelector('.nav-tab.active');
    if (!active || !active.parentElement) return;
    var strip = active.parentElement;
    var tabRect = active.getBoundingClientRect();
    var stripRect = strip.getBoundingClientRect();
    if (tabRect.left < stripRect.left || tabRect.right > stripRect.right) {
      strip.scrollLeft +=
        tabRect.left - stripRect.left - (stripRect.width - tabRect.width) / 2;
    }
  }

  function scan() {
    var frame = findFrame();

    if (!!frame !== hadFrame) {
      hadFrame = !!frame;
      window.scrollTo(0, 0);
    }

    if (frame) {
      if (frame.dataset.bdaLoad !== '1') {
        frame.dataset.bdaLoad = '1';
        frame.addEventListener('load', function () {
          attach(frame);
        });
      }
      attach(frame);
    }

    revealActiveTab();
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(function () {
      scheduled = false;
      scan();
    });
  }

  window.addEventListener('resize', function () {
    fit(findFrame());
  });
  window.addEventListener('load', scan);

  document.addEventListener(
    'click',
    function (event) {
      var target = event.target;
      if (target && target.closest && target.closest('.nav-tab')) {
        setTimeout(scan, 60);
      }
    },
    true
  );

  var root = document.getElementById('root');
  if (root && typeof MutationObserver !== 'undefined') {
    new MutationObserver(schedule).observe(root, {
      childList: true,
      subtree: true
    });
  }

  scan();
})();
