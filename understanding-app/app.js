// Understanding app — Elaborate ideas (openspec elaborate-ideas). Build-less, relative URLs only.
(function () {
  // Tabs
  var nav = document.getElementById('nav');
  nav.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-view]');
    if (!b) return;
    nav.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
    document.querySelectorAll('main > section').forEach(function (s) { s.classList.toggle('on', s.id === b.dataset.view); });
  });
  // Steps: click to expand the why
  document.getElementById('steps').addEventListener('click', function (e) {
    var li = e.target.closest('li');
    if (!li) return;
    li.parentNode.querySelectorAll('li').forEach(function (x) { x.classList.toggle('on', x === li); });
  });
  // Whiteboard demo: the same ideas as whiteboardModel — shapes as data, hit-test for the eraser.
  var svg = document.getElementById('demo');
  var eraserBtn = document.getElementById('eraser');
  var count = document.getElementById('count');
  var eraser = false;
  var colors = ['#c96442', '#2f7dd1', '#2e9e5b', '#c9a227', '#9b4dca'];
  function shapes() { return Array.prototype.slice.call(svg.children); }
  function refresh() { var n = shapes().length; count.textContent = n + ' shape' + (n === 1 ? '' : 's'); }
  eraserBtn.addEventListener('click', function () { eraser = !eraser; eraserBtn.textContent = 'Eraser: ' + (eraser ? 'on' : 'off'); svg.style.cursor = eraser ? 'cell' : 'crosshair'; });
  svg.addEventListener('click', function (e) {
    var r = svg.getBoundingClientRect();
    var x = (e.clientX - r.left) * (520 / r.width);
    var y = (e.clientY - r.top) * (260 / r.height);
    if (eraser) {
      // topmost hit wins — the same rule as shapeAt()
      var list = shapes();
      for (var i = list.length - 1; i >= 0; i--) {
        var b = list[i].getBBox();
        if (x >= b.x - 6 && x <= b.x + b.width + 6 && y >= b.y - 6 && y <= b.y + b.height + 6) { list[i].remove(); break; }
      }
    } else {
      var rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', Math.round(x - 30)); rect.setAttribute('y', Math.round(y - 18));
      rect.setAttribute('width', 60); rect.setAttribute('height', 36); rect.setAttribute('rx', 2);
      rect.setAttribute('fill', 'none'); rect.setAttribute('stroke', colors[shapes().length % colors.length]); rect.setAttribute('stroke-width', 3);
      svg.appendChild(rect);
    }
    refresh();
  });
  svg.style.cursor = 'crosshair';
  refresh();
})();
