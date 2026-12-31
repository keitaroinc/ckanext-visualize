/*
Copyright (c) 2019 Keitaro AB

Use of this source code is governed by an MIT license
that can be found in the LICENSE file or at
https://opensource.org/licenses/MIT.
*/

/* This CKAN module handles the creation of the Data Viewer. Data is rendered
on a chart based on the resource that has been provided. The resource must be
uploaded to DataStore. */

ckan.module('visualize-data', function($) {
  if (document.getElementById('chart-canvas')) {
    var colorPalette = [];
    var CHART_TYPES = {
      BAR: 'bar',
      LINE: 'line',
      POINT: 'scatter'
    };
    var currentChartType = 'bar';
    var currentxAxisType = '';
    var currentyAxisType = '';
    var currentxAxis = '';
    var currentyAxis = '';
    var currentColorAttr = '';
    var currentAggregationType = 'count';
    var chart;
    var chartData = {
      labels: [],
      datasets: [
        {
          label: '',
          data: [],
          fill: false
        }
      ]
    };
    var columns = {};
    var ctx = document.getElementById('chart-canvas').getContext('2d');
    var chartContainer = $('.chart-container');
    var noChartContainer = $('.no-chart-container');
    var unsupportedContainer = $('.chart-unsupported');
    var isSupported = true;
    var xAxisList = $('.x-axis-list');
    var yAxisList = $('.y-axis-list');
    var chartIcon = $('#chart-icon');
    var xAxisHiddenInput = $('input[name="visualize_x_axis"]');
    var yAxisHiddenInput = $('input[name="visualize_y_axis"]');
    var colorAttrHiddenInput = $('input[name="visualize_color_attr"]');
    var aggregationTypeHiddenInput = $('input[name="visualize_aggregation_type"]');
    var lastxAxisEvent;
    var lastyAxisEvent;
    var lastColorAttrEvent;
    var barChartIcon;
    var lineChartIcon;
    var pointChartIcon;
    function getUniqueValues(arr) {
      if (isIE()) {
        var a = [];
        for (var i = 0, l = arr.length; i < l; i++)
          if (a.indexOf(arr[i]) === -1 && arr[i] !== '') a.push(arr[i]);
        return a;
      } else {
        var set = new Set(arr);
        var arr = [];
        set.forEach(function(item) {
          arr.push(item);
        });
        return arr;
      }
    }
  }

  function isIE() {
    var ua = window.navigator.userAgent;
    return /MSIE|Trident/.test(ua);
  }

  /* Aggregated values are summed as floats, so a plain sum can end up as
  4331.002901653001. Round the value shown on the chart to at most 2 decimals,
  dropping trailing zeros. Non-numeric values (text/date labels) pass through. */
  function formatChartValue(value) {
    if (value === null || value === undefined || value === '') {
      return value;
    }

    var num = typeof value === 'number' ? value : parseFloat(value);

    if (isNaN(num) || !isFinite(num)) {
      return value;
    }

    return String(parseFloat(num.toFixed(2)));
  }

  /* The values on the x-axis. Rows without a date have no place on a time axis,
  Chart.js would draw it from 1970 for them. */
  function getxAxisLabels() {
    var labels = getUniqueValues(columns[currentxAxis]);
    if (currentxAxisType !== 'timestamp' && currentxAxisType !== 'date') {
      return labels;
    }
    return labels.filter(function(label) {
      return label !== null;
    });
  }

  /* A day without a time is 2025-01-01 in a date column and 2025-01-01T00:00:00
  in a timestamp column, or 2025-01-01T00:00:00.000 from CKAN 2.12. */
  function hasTimeOfDay(values) {
    return values.some(function(value) {
      return !/^\d{4}-\d{2}-\d{2}(T00:00:00(\.0+)?)?$/.test(value);
    });
  }

  function initChart(xAxisType) {
    var chartOptions = {
      scales: {
        yAxes: [
          {
            ticks: {
              beginAtZero: true
            }
          }
        ],
        xAxes: [
          {
            ticks: {
              beginAtZero: true
            }
          }
        ]
      },
      legend: {
        position: 'bottom',
        display: true
      },
      tooltips: {
        callbacks: {
          label: function(tooltipItem, data) {
            // Scatter charts show the point as (x, y):
            if (currentChartType === CHART_TYPES.POINT) {
              return (
                '(' +
                formatChartValue(tooltipItem.xLabel) +
                ', ' +
                formatChartValue(tooltipItem.yLabel) +
                ')'
              );
            }

            var label = data.datasets[tooltipItem.datasetIndex].label || '';

            if (label) {
              label += ': ';
            }

            var value =
              tooltipItem.value === null || tooltipItem.value === undefined
                ? tooltipItem.yLabel
                : tooltipItem.value;

            return label + formatChartValue(value);
          }
        }
      }
    };

    // Use different options for timestamps:
    if (xAxisType) {
      if (xAxisType == 'timestamp' || xAxisType == 'date') {
        chartOptions.scales.xAxes = [
          {
            type: "time",
            time: {
              // Chart.js shows only the hour, also when the data covers several days
              displayFormats: { hour: 'MMM D, hA' }
            },
            ticks: {
              maxTicksLimit: 8,
              maxRotation: 0,
              minRotation: 0
            }
          }
        ]
        if (!hasTimeOfDay(getxAxisLabels())) {
          chartOptions.scales.xAxes[0].time.minUnit = 'day';
        }
        // If viewing on a phone, place less ticks on the axis:
        if ($(document).width() < 500) {
          chartOptions.scales.xAxes[0].ticks.maxTicksLimit = 4
        }
      }
    }

    chartData.datasets[0].backgroundColor = colorPalette[0];
    chartData.datasets[0].borderColor = colorPalette[0];

    if (currentColorAttr && currentChartType === CHART_TYPES.BAR) {
      chartOptions.scales.yAxes[0].stacked = true;
      chartOptions.scales.xAxes[0].stacked = true;
    }

    if(!currentColorAttr || (currentColorAttr && currentxAxis && !currentyAxis) || (currentColorAttr && !currentxAxis && currentyAxis)) {
      chartOptions.legend.display = false;
    }

    // The size comes from .chart-container in the CSS
    chartOptions.maintainAspectRatio = false;

    chart = new Chart(ctx, {
      type: currentChartType,
      data: chartData,
      options: chartOptions
    });
    updateChartIcon();
  }

  function updateChartIcon() {
    if (currentChartType === 'bar') {
      chartIcon.attr('src', barChartIcon);
    } else if (currentChartType === 'line') {
      chartIcon.attr('src', lineChartIcon);
    } else if (currentChartType === 'scatter') {
      chartIcon.attr('src', pointChartIcon);
    }
  }

  function getChartType(xAxisType, yAxisType) {
    if (
      (xAxisType === 'date' || xAxisType === 'timestamp') &&
      yAxisType === 'numeric'
    ) {
      return CHART_TYPES.LINE;
    } else if (xAxisType === 'numeric' && yAxisType === 'numeric') {
      return CHART_TYPES.POINT;
    } else if (
      xAxisType === 'numeric' ||
      xAxisType === 'text' ||
      xAxisType === 'date' ||
      xAxisType === 'numeric' ||
      xAxisType === 'text' ||
      yAxisType === 'text' ||
      yAxisType === 'numeric' ||
      yAxisType === 'date' ||
      (xAxisType === 'numeric' && yAxisType === 'text') ||
      (xAxisType === 'text' && yAxisType === 'numeric')
    ) {
      return CHART_TYPES.BAR;
    }
  }

  function isSupportedGraphType(xAxisType, yAxisType) {
    if (
      // Unsupported graph types
      (xAxisType === "text" && yAxisType === "text" && currentAggregationType === "sum") ||
      (xAxisType === ("timestamp" || "date") &&
        yAxisType === ("timestamp" || "date")) ||
      (xAxisType === "text" &&
        yAxisType === ("timestamp" || "date")) ||
      (xAxisType === ("timestamp" || "date") &&
        yAxisType === "text") ||
      (xAxisType === "numeric" &&
        yAxisType === ("timestamp" || "date"))
    ) {
      return false;
    } else return true;
  }

  function buildAggregatedData(xValues, yValues) {
    var uniqueLabels = getxAxisLabels();
    var dict = uniqueLabels.map(function(label) {
      return { key: label, value: 0 };
    });

    if (currentAggregationType === 'count_unique') {
      var valueSets = {};
      uniqueLabels.forEach(function(label) { valueSets[label] = {}; });
      for (var i = 0; i < xValues.length; i++) {
        if (valueSets.hasOwnProperty(xValues[i])) {
          valueSets[xValues[i]][yValues[i]] = true;
        }
      }
      dict.forEach(function(d) {
        d.value = Object.keys(valueSets[d.key]).length;
      });
    } else {
      for (var i = 0; i < xValues.length; i++) {
        for (var k = 0; k < dict.length; k++) {
          if (dict[k].key === xValues[i]) {
            if (currentAggregationType === 'sum') {
              dict[k].value += parseFloat(yValues[i]) || 0;
            } else {
              dict[k].value += 1;
            }
            break;
          }
        }
      }
    }
    return dict;
  }

  return {
    initialize: function() {
      var resourceView = this.options.resourceView;
      currentAggregationType = resourceView.visualize_aggregation_type || 'count';
      var resource = {
        id: this.options.resourceId,
        endpoint: this.sandbox.client.endpoint + '/api'
      };
      colorPalette = this.options.colorPalette;

      if (this.options.barChartIcon.indexOf('http') > -1) {
        barChartIcon = this.options.barChartIcon;
      } else if (this.options.barChartIcon.indexOf('/base/images') > -1) {
        barChartIcon = window.ckan.SITE_ROOT + this.options.barChartIcon;
      } else {
        barChartIcon =
          window.ckan.SITE_ROOT +
          '/uploads/chart_icons/' +
          this.options.barChartIcon;
      }

      if (this.options.lineChartIcon.indexOf('http') > -1) {
        lineChartIcon = this.options.lineChartIcon;
      } else if (this.options.lineChartIcon.indexOf('/base/images') > -1) {
        lineChartIcon = window.ckan.SITE_ROOT + this.options.lineChartIcon;
      } else {
        lineChartIcon =
          window.ckan.SITE_ROOT +
          '/uploads/chart_icons/' +
          this.options.lineChartIcon;
      }

      if (this.options.pointChartIcon.indexOf('http') > -1) {
        pointChartIcon = this.options.pointChartIcon;
      } else if (this.options.pointChartIcon.indexOf('/base/images') > -1) {
        pointChartIcon = window.ckan.SITE_ROOT + this.options.pointChartIcon;
      } else {
        pointChartIcon =
          window.ckan.SITE_ROOT +
          '/uploads/chart_icons/' +
          this.options.pointChartIcon;
      }

      var filters = resourceView.filters || [];
      var queryParams = {
        filters: [],
        sort: [],
        size: 100000
      };

      $.each(filters, function(field, values) {
        queryParams.filters.push({ type: 'term', field: field, term: values });
      });

      this.fetchData(
        resource,
        queryParams,
        this.prepareDataForChart.bind(this)
      );
    },
    fetchData: function(resource, queryParams, callback) {
      $.when(
        recline.Backend.Ckan.fetch(resource),
        recline.Backend.Ckan.query(queryParams, resource)
      ).done(function(fetch, query) {
        callback({ fields: fetch.fields, hits: query.hits });
      });
    },
    prepareDataForChart: function(data) {
      $.each(data.fields, function(i, item) {
        if (item.id !== '_id') {
          columns[item.id] = [];
        }
      });

      $.each(data.hits, function(i, item) {
        $.each(item, function(field, value) {
          if (field !== '_id') {
            columns[field].push(value);
          }
        });
      });

      this.drawChart();
    },
    drawChart: function() {
      var xAxisType = null
      initChart(xAxisType);
      this.initDragging(columns);
    },
    initDragging: function(columns) {
      Sortable.create(document.getElementById('all-columns'), {
        group: {
          name: 'columns',
          pull: 'clone',
          put: ['x-axis', 'y-axis', 'color-attr']
        },
        animation: 150
      });

      Sortable.create(document.getElementById('x-axis'), {
        group: {
          name: 'x-axis',
          put: function(to) {
            return to.el.children.length <= 1;
          }
        },
        animation: 150,
        onAdd: function onAdd(evt) {
          onColumnAdd(evt);
        },
        onRemove: function onRemove(evt) {
          onColumnRemove(evt);
        }
      });

      Sortable.create(document.getElementById('y-axis'), {
        group: {
          name: 'y-axis',
          put: function(to) {
            return to.el.children.length <= 1;
          }
        },
        animation: 150,
        onAdd: function onAdd(evt) {
          onColumnAdd(evt);
        },
        onRemove: function onRemove(evt) {
          onColumnRemove(evt);
        }
      });

      Sortable.create(document.getElementById('color-attr'), {
        group: {
          name: 'color-attr',
          put: function(to) {
            return to.el.children.length <= 1;
          }
        },
        animation: 150,
        onAdd: function onAdd(evt) {
          onColumnAdd(evt);
        },
        onRemove: function onRemove(evt) {
          onColumnRemove(evt);
        }
      });

      function onColumnAdd(evt) {
        var item = $(evt.item);
        var column = item.attr('data-column');
        var columnType = item.attr('data-column-type');
        var to = $(evt.to).attr('id');
        unsupportedContainer.addClass('d-none');
        isSupported = true;
        if(to === 'y-axis') {
          lastyAxisEvent = { item: evt.item, to: evt.to };
          currentyAxisType = columnType;
          currentyAxis = column;
        }
        if(to === 'x-axis') {
          lastxAxisEvent = { item: evt.item, to: evt.to };
          currentxAxisType = columnType;
          currentxAxis = column;
        }
        isSupported = isSupportedGraphType(currentxAxisType, currentyAxisType);
        if(!isSupported) {
          chartContainer.addClass('d-none');
          noChartContainer.removeClass('d-none');
          unsupportedContainer.removeClass('d-none');
        }
        if (columns[column] && isSupported) {
          if (to === 'x-axis') {
            currentxAxisType = columnType;
            currentxAxis = column;
            currentChartType =
              getChartType(currentxAxisType, currentyAxisType) || 'bar';
            if (currentChartType === CHART_TYPES.POINT) {
              if (chartData.datasets[0].data.length === 0) {
                chartData.datasets[0].data = columns[currentxAxis].map(function(
                  num
                ) {
                  return {
                    x: num
                  };
                });
                chartData.datasets[0].data = columns[currentyAxis].map(function(
                  num,
                  i
                ) {
                  return $.extend({}, chartData.datasets[0].data[i], {
                    y: num
                  });
                });
              } else {
                chartData.datasets[0].data = columns[currentxAxis].map(function(
                  num,
                  i
                ) {
                  return $.extend({}, chartData.datasets[0].data[i], {
                    x: num
                  });
                });
                chartData.datasets[0].data = columns[currentyAxis].map(function(
                  num,
                  i
                ) {
                  return $.extend({}, chartData.datasets[0].data[i], {
                    y: num
                  });
                });
              }
            } else {
              $.each(getxAxisLabels(), function(i, item) {
                chartData.labels.push(item);
              });

              if (currentyAxis) {
                var dict = buildAggregatedData(columns[currentxAxis], columns[currentyAxis]);
                for(var k in dict) {
                  chartData.datasets[0].data.push(dict[k].value);
                }
              }

              if (currentyAxis && lastColorAttrEvent) {
                onColumnAdd(lastColorAttrEvent);
              }
            }

            chart.destroy();
            initChart(currentxAxisType);

            chartContainer.removeClass('d-none');
            noChartContainer.addClass('d-none');

            xAxisHiddenInput.val(currentxAxis);
          } else if (to === 'y-axis') {
            currentyAxisType = columnType;
            currentyAxis = column;
            currentChartType =
              getChartType(currentxAxisType, currentyAxisType) || 'bar';

            if (currentChartType === CHART_TYPES.POINT) {
              if (chartData.datasets[0].data.length === 0) {
                chartData.datasets[0].data = columns[currentxAxis].map(function(
                  num
                ) {
                  return {
                    x: num
                  };
                });
                chartData.datasets[0].data = columns[currentyAxis].map(function(
                  num,
                  i
                ) {
                  return $.extend({}, chartData.datasets[0].data[i], {
                    y: num
                  });
                });
              } else {
                chartData.datasets[0].data = columns[currentxAxis].map(function(
                  num,
                  i
                ) {
                  return $.extend({}, chartData.datasets[0].data[i], {
                    x: num
                  });
                });
                chartData.datasets[0].data = columns[currentyAxis].map(function(
                  num,
                  i
                ) {
                  return $.extend({}, chartData.datasets[0].data[i], {
                    y: num
                  });
                });
              }
            } else {
              if (currentxAxis) {
                var dict = buildAggregatedData(columns[currentxAxis], columns[currentyAxis]);
                for(var k in dict) {
                  chartData.datasets[0].data.push(dict[k].value);
                }
              }
              if (currentxAxis && lastColorAttrEvent) {
                onColumnAdd(lastColorAttrEvent);
              }
            }
            chart.destroy();
            initChart(currentxAxisType);

            chartContainer.removeClass('d-none');
            noChartContainer.addClass('d-none');

            yAxisHiddenInput.val(currentyAxis);
          } else if (to === 'color-attr') {
            currentColorAttr = column;
            lastColorAttrEvent = { item: evt.item, to: evt.to };

            if (currentxAxis && currentyAxis) {
              if (currentChartType === CHART_TYPES.BAR) {
                chartData.datasets = [];

                var uniqueColorVals = getUniqueValues(columns[column]);
                var uniqueXLabels = getxAxisLabels();
                chartData.labels = uniqueXLabels;

                var currentIndex = 0;
                var colorsIndex = 0;

                uniqueColorVals.forEach(function(colorVal, i) {
                  var currentColor = colorPalette[i];

                  if (!currentColor) {
                    currentColor = colorPalette[colorsIndex];
                    if (!currentColor) {
                      currentIndex = 0;
                      currentColor = colorPalette[colorsIndex];
                    } else {
                      colorsIndex++;
                    }
                  }

                  // Build aggregated value per X-axis group for this color value
                  var xAggMap = {};
                  var xUniqueSets = {};
                  uniqueXLabels.forEach(function(xVal) {
                    xAggMap[xVal] = 0;
                    if (currentAggregationType === 'count_unique') xUniqueSets[xVal] = {};
                  });

                  for (var rowIdx = 0; rowIdx < columns[column].length; rowIdx++) {
                    if (columns[column][rowIdx] === colorVal) {
                      var xVal = columns[currentxAxis][rowIdx];
                      var yVal = columns[currentyAxis][rowIdx];
                      if (!xAggMap.hasOwnProperty(xVal)) continue;
                      if (currentAggregationType === 'sum') {
                        xAggMap[xVal] += parseFloat(yVal) || 0;
                      } else if (currentAggregationType === 'count_unique') {
                        xUniqueSets[xVal][yVal] = true;
                      } else {
                        xAggMap[xVal] += 1;
                      }
                    }
                  }

                  if (currentAggregationType === 'count_unique') {
                    uniqueXLabels.forEach(function(xVal) {
                      xAggMap[xVal] = Object.keys(xUniqueSets[xVal]).length;
                    });
                  }

                  chartData.datasets.push({
                    label: colorVal,
                    backgroundColor: currentColor,
                    data: uniqueXLabels.map(function(xVal) { return xAggMap[xVal]; })
                  });
                });
              } else if (currentChartType === CHART_TYPES.POINT) {
                var colors = [];

                // Extract the unique values from the selected column
                var unique = getUniqueValues(columns[column]);

                var columnColorsMapping = {};
                var colorsIndex = 0;

                // For each value assign a color
                unique.forEach(function(value, i) {
                  var currentColor = colorPalette[i];

                  if (!currentColor) {
                    currentColor = colorPalette[colorsIndex];
                    if (!currentColor) {
                      currentIndex = 0;
                      currentColor = colorPalette[colorsIndex];
                    } else {
                      colorsIndex++;
                    }
                  }

                  columnColorsMapping[value] = currentColor;
                });

                columns[column].forEach(function(value) {
                  colors.push(columnColorsMapping[value]);
                });
                chartData.datasets[0].backgroundColor = colors;
              } else if (currentChartType === CHART_TYPES.LINE) {
                // Extract the unique values from the selected column
                var unique = getUniqueValues(columns[column]);

                var columnColorsMapping = {};
                var colorsIndex = 0;

                // For each value assign a color
                unique.forEach(function(value, i) {
                  var currentColor = colorPalette[i];

                  if (!currentColor) {
                    currentColor = colorPalette[colorsIndex];
                    if (!currentColor) {
                      currentIndex = 0;
                      currentColor = colorPalette[colorsIndex];
                    } else {
                      colorsIndex++;
                    }
                  }

                  columnColorsMapping[value] = currentColor;
                });

                chartData.datasets = [];
                var uniqueLabels = getxAxisLabels();
                chartData.labels = uniqueLabels;

                // Build aggregated value per X-axis group for each color value
                var dataByColor = {};
                var uniqueSetsByColor = {};
                unique.forEach(function(colorVal) {
                  dataByColor[colorVal] = {};
                  uniqueSetsByColor[colorVal] = {};
                });

                for (var i = 0; i < columns[column].length; i++) {
                  var colorVal = columns[column][i];
                  var xVal = columns[currentxAxis][i];
                  var yVal = columns[currentyAxis][i];

                  if (currentAggregationType === 'count_unique') {
                    if (!uniqueSetsByColor[colorVal][xVal]) {
                      uniqueSetsByColor[colorVal][xVal] = {};
                    }
                    uniqueSetsByColor[colorVal][xVal][yVal] = true;
                  } else if (currentAggregationType === 'sum') {
                    dataByColor[colorVal][xVal] =
                      (dataByColor[colorVal][xVal] || 0) + (parseFloat(yVal) || 0);
                  } else {
                    dataByColor[colorVal][xVal] =
                      (dataByColor[colorVal][xVal] || 0) + 1;
                  }
                }

                if (currentAggregationType === 'count_unique') {
                  unique.forEach(function(colorVal) {
                    for (var xKey in uniqueSetsByColor[colorVal]) {
                      dataByColor[colorVal][xKey] =
                        Object.keys(uniqueSetsByColor[colorVal][xKey]).length;
                    }
                  });
                }

                for (var key in columnColorsMapping) {
                  var dataset = {
                    label: key,
                    data: [],
                    backgroundColor: columnColorsMapping[key],
                    borderColor: columnColorsMapping[key],
                    fill: false
                  };
                  uniqueLabels.forEach(function(label) {
                    dataset.data.push(dataByColor[key].hasOwnProperty(label) ? dataByColor[key][label] : null);
                  });
                  chartData.datasets.push(dataset);
                }
              }
            }

            colorAttrHiddenInput.val(column);

            chart.destroy();
            initChart(currentxAxisType);
          }

          chart.update();
        }
      }

      function onColumnRemove(evt) {
        var item = $(evt.item);
        var column = item.attr('data-column');
        var from = $(evt.from).attr('id');
        unsupportedContainer.addClass('d-none');
        if (columns[column]) {
          if (from === 'x-axis') {
            chartData.labels = [];
            chartData.datasets[0].data = [];
            currentxAxisType = null;
            currentxAxis = null;
            if (yAxisList.find('li').length === 0) {
              chartContainer.addClass('d-none');
              noChartContainer.removeClass('d-none');
            }
            xAxisHiddenInput.val('');
          } else if (from === 'y-axis') {
            chartData.datasets[0].data = [];
            currentyAxisType = null;
            currentyAxis = null;
            if (xAxisList.find('li').length === 0) {
              chartContainer.addClass('d-none');
              noChartContainer.removeClass('d-none');
            }
            yAxisHiddenInput.val('');
          } else if (from === 'color-attr') {
            chartData = {
              labels: [],
              datasets: [
                {
                  label: '',
                  data: [],
                  fill: false
                }
              ]
            };

            currentColorAttr = null;
            lastColorAttrEvent = null;

            chart.destroy();
            initChart(currentxAxisType);

            if (currentxAxis) {
              onColumnAdd(lastxAxisEvent);
            }

            if (currentyAxis) {
              onColumnAdd(lastyAxisEvent);
            }

            colorAttrHiddenInput.val('');
          }
          currentChartType =
            getChartType(currentxAxisType, currentyAxisType) || 'bar';
          item.remove();
          chart.update();
        }
      }

      $('.aggregation-option').on('click', function() {
        var newType = $(this).data('aggregation');
        if (newType === currentAggregationType) return;
        currentAggregationType = newType;
        aggregationTypeHiddenInput.val(newType);

        $('.aggregation-option').removeClass('active');
        $(this).addClass('active');

        if (currentxAxis && currentyAxis && currentChartType !== CHART_TYPES.POINT) {
          chartData.labels = [];
          chartData.datasets = [{ label: '', data: [], fill: false }];
          onColumnAdd(lastxAxisEvent);
        }
      });

      this.drawChartFromPredefinedView(onColumnAdd);
    },
    drawChartFromPredefinedView: function(onColumnAdd) {
      var xAxisColumn = this.options.resourceView.visualize_x_axis;
      var yAxisColumn = this.options.resourceView.visualize_y_axis;
      var colorAttr = this.options.resourceView.visualize_color_attr;
      var savedAggType = this.options.resourceView.visualize_aggregation_type || 'count';
      aggregationTypeHiddenInput.val(savedAggType);
      $('.aggregation-option').removeClass('active');
      $('.aggregation-option[data-aggregation="' + savedAggType + '"]').addClass('active');

      if (xAxisColumn) {
        var item = $('div[data-column="' + xAxisColumn + '"]');
        var to = $('#x-axis');
        const payload = { item: item[0], to: to[0] };
        item.clone().appendTo(to);
        onColumnAdd(payload);
      }

      if (yAxisColumn) {
        var item = $('div[data-column="' + yAxisColumn + '"]');
        var to = $('#y-axis');
        const payload = { item: item[0], to: to[0] };
        item.clone().appendTo(to);
        onColumnAdd(payload);
      }

      if (colorAttr) {
        var item = $('div[data-column="' + colorAttr + '"]');
        var to = $('#color-attr');
        const payload = { item: item[0], to: to[0] };
        item.clone().appendTo(to);
        onColumnAdd(payload);
      }
    }
  };
});

