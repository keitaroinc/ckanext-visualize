[![CI][]][1] [![Coverage][]][2] [![Gitter][]][3] [![Pypi][]][4] [![Python][]][5] [![CKAN][]][6]

# ckanext-visualize

CKAN extension which allows users to visualize data in a very efficient and
intuitive way, in a simple to use User Interface. The viewer automatically
creates the most meaningful chart based on the chosen columns. Administrators
can create predefined charts and easily configure them based on the needs.


## Requirements

Compatibility with core CKAN versions:

| CKAN version    | Compatible?   |
| --------------- | ------------- |
| 2.12            | yes, with the classic and the Midnight Blue theme |
| 2.11            | yes           |
| 2.10            | yes, but not with its optional Bootstrap 3 theme (`public-bs3` and `templates-bs3`) |
| 2.9             | no, use version 1.0.0 |

The extension also needs:

* **The DataStore**, with the `datastore` plugin enabled. Charts are only available for
  resources whose data is in the DataStore. To load files into it automatically, use for
  example [XLoader](https://github.com/ckan/ckanext-xloader) or
  [DataPusher](https://github.com/ckan/datapusher).
* **natsort**, a Python package that is installed together with the extension.

No other CKAN extensions are needed.


## Features

* **Intuitive and easy to use**. This CKAN extension enables users to easily build and visualize charts that are simple to use.
* **Predefined charts**. Administrators can create meaningful charts for users as CKAN views, so they can immediately visualize and understand the data.
* **Standalone chart viewer**. The extension allows the chart viewer to be embedded on third-party websites without creating CKAN views.
* **Intelligent chart type selection**. Depending on the data types of the columns that are chosen, the extension automatically chooses the most appropriate type to visualize the data.
* **Drag-and-drop columns**. Creating a chart is as easy as dragging a column from the list of all available columns into the X or Y axis.
* **Color attribute**. Data in the chart can be grouped based on the selected column and colored for each distinct value.
* **Visually distinct columns**. All available columns that can be dragged are color coded based on the data type of the column and have a specific icon defined in a legend.
* **Chart types**. The viewer supports the following types of chart: bar, line and point, with more coming in the next release.
* **Customizable color palette**. The extension comes with a default color palette that is using carefully chosen colors that are accessible, with the possibility to change them and add additional ones from a configuration page.
* **Customizable chart type icons**. For each supported chart type, there is a corresponding icon that can be customized from a configuration page.
* **Mobile support**. Drag-and-drop functionality is supported on mobile devices as well.
* **Responsive**. The extension is optimized to work across many screen sizes, from mobile to desktop.


## Used technologies

* HTML, CSS, Bootstrap, JavaScript, jQuery, Chart.js, SortableJS, Python


## Screenshots

* Predefined chart
![image](screenshots/predefined-chart.png)

* Intelligent chart type selection
![image](screenshots/line-chart.png)

* Drag-and-drop columns
![image](screenshots/drag-and-drop.png)

* Color attributes
![image](screenshots/color-attributes.png)

* Chart colors
![image](screenshots/chart-colors.png)

* Data types
![image](screenshots/data-types.png)

* Chart types
![image](screenshots/chart-types.png)

* Customizable color palette
![image](screenshots/customizable-color-palette.png)


## Installation

To install ckanext-visualize:

1. Set up the [DataStore](https://docs.ckan.org/en/latest/maintaining/datastore.html),
   if your site doesn't have it yet.

2. Activate your CKAN virtual environment, for example:

    
    ```. /usr/lib/ckan/default/bin/activate```

3. Install the ckanext-visualize Python package into your virtual environment:

    
    ```pip install "ckanext-visualize>=2.0.0"```

4. Add `visualize` to the `ckan.plugins` setting in your CKAN
   config file (by default the config file is located at
   `/etc/ckan/default/ckan.ini`). `datastore` must be there too, for example:


    ```ckan.plugins = datastore visualize```

5. Restart CKAN. For example if you've deployed CKAN with uWSGI and Supervisor:

    
    ```sudo supervisorctl restart ckan-uwsgi:*```


## Development Installation

To install ckanext-visualize for development, activate your CKAN virtualenv and
do:

    git clone https://github.com/keitaroinc/ckanext-visualize.git
    cd ckanext-visualize
    pip install -e .
    pip install -r requirements.txt
    pip install -r dev-requirements.txt


## Running the Tests

To run the tests, do:

    pytest --ckan-ini=test.ini

To run the tests and produce a coverage report, first make sure you have
`pytest-cov` installed in your virtualenv (`pip install pytest-cov`) then run:

    pytest --ckan-ini=test.ini  --cov=ckanext.visualize

The JavaScript tests only need Node.js (tested with version 22), no npm packages:

    node --test ckanext/visualize/tests/js/*.test.js


## Chart icons

The default icons that are used for the types of chart are taken from [The R Graph Gallery](https://www.r-graph-gallery.com).

A sysadmin can upload other icons on the configuration page, as PNG or JPEG files. SVG files are refused, because they can contain scripts. The files are stored under `ckan.storage_path`, and `ckan.max_image_size` limits their size.


## Illustration


The illustration that is used is a modified version based on the open-source illustration from [Katerina Limpitsouni](https://undraw.co/).


## Known issues

* **Performance**. If a resource contains large data, e.g. more than 10000 rows, the viewer may be slower as it needs more time to prepare the data.
* **Internet Explorer**. The HTML element `<input type="color">` is not supported in Internet Explorer, therefore the color picker does not work in the administrator configuration page.

  [CI]: https://github.com/keitaroinc/ckanext-visualize/workflows/CI/badge.svg?branch=master
  [1]: https://github.com/keitaroinc/ckanext-visualize/actions
  [Coverage]: https://coveralls.io/repos/github/keitaroinc/ckanext-visualize/badge.svg?branch=master
  [2]: https://coveralls.io/github/keitaroinc/ckanext-visualize?branch=master
  [Gitter]: https://badges.gitter.im/keitaroinc/ckan.svg
  [3]: https://gitter.im/keitaroinc/ckan?utm_source=badge&utm_medium=badge&utm_campaign=pr-badge
  [Pypi]: https://img.shields.io/pypi/v/ckanext-visualize
  [4]: https://pypi.org/project/ckanext-visualize
  [Python]: https://img.shields.io/badge/python-3.10%20%7C%203.11%20%7C%203.14-blue
  [5]: https://www.python.org
  [CKAN]: https://img.shields.io/badge/ckan-2.10%20%7C%202.11%20%7C%202.12-red
  [6]: https://www.ckan.org
