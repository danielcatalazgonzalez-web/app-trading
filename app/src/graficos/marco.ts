import type { IChartApiBase, IPrimitivePaneRenderer, IPrimitivePaneView, ISeriesApi, ISeriesPrimitive, SeriesAttachedParameter, SeriesType, Time } from "lightweight-charts";

type Objetivo = Parameters<IPrimitivePaneRenderer["draw"]>[0];

abstract class Primitiva implements ISeriesPrimitive<Time> {
  protected chart: IChartApiBase<Time> | null = null;
  protected serie: ISeriesApi<SeriesType, Time> | null = null;
  attached({ chart, series }: SeriesAttachedParameter<Time>) {
    this.chart = chart;
    this.serie = series;
  }
  detached() {
    this.chart = null;
    this.serie = null;
  }
  abstract paneViews(): readonly IPrimitivePaneView[];
}

/** Marco dorado alrededor de la vela del setup, como en el artefacto. */
export class MarcoSetup extends Primitiva {
  constructor(private readonly vela: { time: Time; high: number; low: number }, private readonly color: string) {
    super();
  }
  paneViews(): readonly IPrimitivePaneView[] {
    return [{
      renderer: () => ({
        draw: (objetivo: Objetivo) => {
          if (!this.chart || !this.serie) return;
          const x = this.chart.timeScale().timeToCoordinate(this.vela.time);
          const arriba = this.serie.priceToCoordinate(this.vela.high);
          const abajo = this.serie.priceToCoordinate(this.vela.low);
          if (x === null || arriba === null || abajo === null) return;
          const ancho = Math.max(7, this.chart.timeScale().options().barSpacing * 1.4);
          objetivo.useMediaCoordinateSpace(({ context }) => {
            context.strokeStyle = this.color;
            context.lineWidth = 1.5;
            context.strokeRect(x - ancho / 2, arriba - 4, ancho, abajo - arriba + 8);
          });
        },
      }),
    }];
  }
}

/** Sombreado suave desde la entrada hacia la derecha: lo que pasó después. */
export class ZonaDespues extends Primitiva {
  constructor(private readonly desde: Time, private readonly color: string) {
    super();
  }
  paneViews(): readonly IPrimitivePaneView[] {
    return [{
      zOrder: () => "bottom",
      renderer: () => ({
        draw: () => {},
        drawBackground: (objetivo: Objetivo) => {
          if (!this.chart) return;
          const x = this.chart.timeScale().timeToCoordinate(this.desde);
          if (x === null) return;
          objetivo.useMediaCoordinateSpace(({ context, mediaSize }) => {
            context.globalAlpha = 0.09;
            context.fillStyle = this.color;
            context.fillRect(x, 0, mediaSize.width - x, mediaSize.height);
            context.globalAlpha = 1;
          });
        },
      }),
    }];
  }
}
