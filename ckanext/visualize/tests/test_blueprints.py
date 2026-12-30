"""
Copyright (c) 2019 Keitaro AB

Use of this source code is governed by an MIT license
that can be found in the LICENSE file or at
https://opensource.org/licenses/MIT.
"""

import json

import pytest

from ckan.model.system_info import get_system_info
from ckan.tests import helpers, factories
from ckan.plugins.toolkit import url_for

from ckanext.visualize.default_color_palette import DEFAULT_COLORS
from ckanext.visualize.helpers import get_color_palette


def sysadmin_headers():
    """ Logs in with an API token, which works on every CKAN version. """
    return {'Authorization': factories.SysadminWithToken()['token']}


@pytest.mark.usefixtures('with_plugins', 'clean_db')
class TestVisualizeDataController(object):

    def test_visualize_data_endpoint_no_resource_provided(self, app):
        url = url_for(u'/visualize_data')
        response = app.get(url=url)

        assert 'Please provide the query parameter' in response.body

    def test_visualize_data_endpoint_resource_not_found(self, app):
        url = url_for(u'/visualize_data')
        response = app.get(url + '?resource_id=test')

        assert 'The provided resource with id `test` was not found.' in \
            response.body

    def test_visualize_data_endpoint_not_authorized(self, app):
        url = url_for(u'/visualize_data')
        org = factories.Organization()
        dataset = factories.Dataset(private=True, owner_org=org.get('id'))
        resource = factories.Resource(
            schema='',
            validation_options='',
            package_id=dataset.get('id'),
            datastore_active=True,
        )
        resource_id = resource.get('id')
        data = {
            'fields': [
                {'id': 'Age', 'type': 'numeric'},
                {'id': 'Name', 'type': 'text'},
            ],
            'records': [
                {'Age': 35, 'Name': 'John'},
                {'Age': 28, 'Name': 'Sara'},
            ],
            'force': True,
            'resource_id': resource_id,
        }
        helpers.call_action('datastore_create', **data)
        response = app.get(url + '?resource_id={0}'.format(resource_id))

        assert 'You don\'t have access to the resource with id' in response.body

    def test_visualize_data_endpoint(self, app):
        url = url_for(u'/visualize_data')
        dataset = factories.Dataset()
        resource = factories.Resource(
            schema='',
            validation_options='',
            package_id=dataset.get('id'),
            datastore_active=True,
        )
        resource_id = resource.get('id')
        data = {
            'fields': [
                {'id': 'Age', 'type': 'numeric'},
                {'id': 'Name', 'type': 'text'},
            ],
            'records': [
                {'Age': 35, 'Name': 'John'},
                {'Age': 28, 'Name': 'Sara'},
            ],
            'force': True,
            'resource_id': resource_id,
        }
        helpers.call_action('datastore_create', **data)
        response = app.get(url + '?resource_id={0}'.format(resource_id))

        assert '<div class="chart-container d-none">' in \
            response.body


@pytest.mark.usefixtures('with_plugins', 'clean_db')
class TestAdminController(object):

    def test_visualize_data_endpoint_admin(self, app):
        headers = sysadmin_headers()
        url = url_for(u'admin_visualize.visualize_data')
        response = app.get(url=url, headers=headers)

        assert 'Visualize' in response.body

    @helpers.change_config('visualize_colors', '{"color_1":"#fff"}')
    def test_visualize_data_endpoint_predefined_color(self, app):
        headers = sysadmin_headers()
        url = url_for(u'admin_visualize.visualize_data')
        response = app.get(url=url, headers=headers)

        assert 'Visualize' in response.body

    def test_visualize_data_endpoint_post(self, app):
        headers = sysadmin_headers()
        url = url_for(u'admin_visualize.visualize_data')
        params = {
            'save': True,
            'color_1': '#332288',
            'color_2': '#117733',
        }
        response = app.post(url=url, headers=headers, params=params, follow_redirects=False)

        assert 302 == response.status_code

    def test_visualize_data_endpoint_post_icon_url(self, app):
        headers = sysadmin_headers()
        url = url_for(u'admin_visualize.visualize_data')
        params = {
            'save': True,
            'bar_chart_upload': 'http://example.com/image.png'
        }
        response = app.post(url=url, headers=headers,
                            params=params, follow_redirects=False)

        assert 302 == response.status_code

    def test_visualize_data_endpoint_post_icon_upload(self, app):
        headers = sysadmin_headers()
        url = url_for(u'admin_visualize.visualize_data')
        params = {
            'save': True,
            'bar_chart': 'Line-symbol.png',
            'bar_chart_upload': "<FileStorage: 'Line-symbol.png' ('image/png')>"
        }
        response = app.post(url=url, headers=headers, params=params, follow_redirects=False)

        assert 302 == response.status_code

    def test_visualize_data_endpoint_reset(self, app):
        helpers.call_action('config_option_update',
                            visualize_colors='[{"color_1": "#123456"}]',
                            bar_chart_icon='http://example.com/bar.png',
                            line_chart_icon='http://example.com/line.png',
                            point_chart_icon='http://example.com/point.png')
        assert get_color_palette() == ['#123456']

        headers = sysadmin_headers()
        url_no_params = url_for(u'admin_visualize.visualize_data')
        url_with_params = url_no_params + '?reset=true'
        response = app.post(url=url_with_params, headers=headers, follow_redirects=False)

        assert 302 == response.status_code
        assert get_color_palette() == DEFAULT_COLORS
        # In the database, so that they are still there after a restart
        assert json.loads(get_system_info('visualize_colors')) == [
            {'color_%s' % number: color} for number, color in enumerate(DEFAULT_COLORS, 1)]
        assert get_system_info('bar_chart_icon') == '/base/images/Bar-symbol.png'
        assert get_system_info('line_chart_icon') == '/base/images/Line-symbol.png'
        assert get_system_info('point_chart_icon') == '/base/images/Point-symbol.png'
