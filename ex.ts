function maxProfit(prices: number[]): number {
  let posComprar = 0;
  let posVender = 1;
  let gananciaMax = 0;

  while (posVender < prices.length) {
    if (prices[posVender] < prices[posComprar]) {
      posComprar = posVender;
      posVender++;
    } else {
      const gananciaTemp =
        prices[posVender] - prices[posComprar];

      if (gananciaTemp > gananciaMax) {
        gananciaMax = gananciaTemp
      }
    }
    posVender++
  }
  return gananciaMax;
}

const prices = [7, 1, 5, 3, 6, 4];
//dos apuntadores, comprar y vender
// si comprar es mayor a vender, recorremos ambos, ahora estamos en comprar 1 vender 5, no recorremos
//restar vender - comprar, si es mayor al valor actual actualizamos const gananciaMaxima y recorremos apuntador de vender
// comprueba de nuevo si comprar es mayor a vender, no lo es, calculamos ganancia maxima, no es mayor a 4, recorremos a 6
//comprueba si es mayor a comprar, no lo es, calculamos ganancia maxima, es 5 , es mayor a 4, actualizamos a 5 ganancia maxima y recorremos a 4

//puntero comprar solo se mueve a la izquierda si es mayor que vender y no es el ultimo numero en el arreglo
console.log(maxProfit(prices)); // 5