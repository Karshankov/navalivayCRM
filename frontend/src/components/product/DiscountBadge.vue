<template>
  <!--
    Плашка «в этой линейке есть скидки». Числа на ней сознательно нет: на
    родительской линейке подешеветь могло что-то во вложенной, и процент с её
    обложки относился бы к товару, которого на этом уровне не видно. Точная
    глубина скидки живёт бейджем рядом с самой позицией.

    Компонент отвечает только за внешний вид. Где плашка стоит, решает тот, кто
    её показывает: на карточке линейки она в потоке, на карточке категории
    прижата к низу картинки.
  -->
  <p class="discount-badge">Скидки</p>
</template>

<style scoped>
.discount-badge {
  margin: 0;
  /* Та же высота и радиус, что у кнопки «Добавить за 4 BYN»: при
     радиусе 10px высота 17px давала круглые края — радиус занимал
     почти две трети высоты. На 31px он читается как скруглённый
     угол, а не как пилюля. */
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 8px;
  border-radius: 6px;
  background: var(--customer-red-gradient);
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
  font-weight: 700;
  font-size: 9px;
  line-height: 1;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  color: #ffffff;
  white-space: nowrap;
}
</style>
