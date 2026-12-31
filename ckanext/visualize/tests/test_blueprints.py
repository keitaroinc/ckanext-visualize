"""
Copyright (c) 2019 Keitaro AB

Use of this source code is governed by an MIT license
that can be found in the LICENSE file or at
https://opensource.org/licenses/MIT.
"""

import json
import os
from io import BytesIO

import pytest

from ckan.model.system_info import delete_system_info, get_system_info
from ckan.tests import helpers, factories
from ckan.plugins.toolkit import url_for

from ckanext.visualize.default_color_palette import DEFAULT_COLORS
from ckanext.visualize.helpers import get_color_palette


def sysadmin_headers():
    """ Logs in with an API token, which works on every CKAN version. """
    return {'Authorization': factories.SysadminWithToken()['token']}


def save(app, fields):
    """ Saves the admin form the way a browser sends it.

    All fields of the page are in the request, also the empty ones. A file field
    without a chosen file has an empty filename, which the test client can't send. """
    names = ['%s_chart' % kind for kind in ('bar', 'line', 'point')]
    values = dict(dict.fromkeys(names, ''), **fields)
    values['save'] = ''
    part = '--boundary\r\nContent-Disposition: form-data; name="%s"'
    lines = [(part + '\r\n\r\n%s\r\n') % item for item in values.items()]
    lines += [(part + '; filename=""\r\nContent-Type: application/octet-stream\r\n\r\n\r\n')
              % (name + '_upload') for name in names]
    response = app.post(url_for('admin_visualize.visualize_data'), headers=sysadmin_headers(),
                        data=''.join(lines) + '--boundary--\r\n',
                        content_type='multipart/form-data; boundary=boundary',
                        follow_redirects=False)

    assert response.status_code == 302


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

    def test_save_stores_the_colors(self, app):
        # More than 9, because color_10 must come after color_2
        colors = ['#0000%02d' % number for number in range(1, 12)]
        save(app, {'color_%s' % number: color for number, color in enumerate(colors, 1)})

        assert get_color_palette() == colors
        # In the database, so that they are still there after a restart
        assert json.loads(get_system_info('visualize_colors')) == [
            {'color_%s' % number: color} for number, color in enumerate(colors, 1)]

    def test_save_stores_the_icons(self, app):
        save(app, {'color_1': '#332288',
                   'bar_chart': 'http://example.com/bar.png',
                   'line_chart': '/base/images/Point-symbol.png'})

        assert get_system_info('bar_chart_icon') == 'http://example.com/bar.png'
        assert get_system_info('line_chart_icon') == '/base/images/Point-symbol.png'
        assert get_system_info('point_chart_icon') == '/base/images/Point-symbol.png'

    def test_save_keeps_the_icons_that_are_not_changed(self, app):
        save(app, {'color_1': '#332288', 'bar_chart': 'http://example.com/bar.png'})
        save(app, {'color_1': '#117733'})

        assert get_color_palette() == ['#117733']
        assert get_system_info('bar_chart_icon') == 'http://example.com/bar.png'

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


HERE = os.path.dirname(__file__)
with open(os.path.join(HERE, '../public/base/images/Bar-symbol.png'), 'rb') as image_file:
    PNG = image_file.read()
with open(os.path.join(HERE, 'data/icon.jpg'), 'rb') as image_file:
    JPEG = image_file.read()
SVG = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
GIF = b'GIF89a\x01\x00\x01\x00\x00\x00\x00;'


@pytest.mark.usefixtures('with_plugins', 'clean_db')
class TestIconUpload(object):

    @pytest.fixture(autouse=True)
    def storage(self, with_plugins, app, monkeypatch, ckan_config, tmpdir):
        # After with_plugins and app, because they load the settings again
        monkeypatch.setitem(ckan_config, 'ckan.storage_path', str(tmpdir))
        self.folder = tmpdir.join('storage', 'uploads', 'chart_icons')
        # The settings that these tests change are put back afterwards
        names = ('visualize_colors', 'bar_chart_icon', 'line_chart_icon', 'point_chart_icon')
        for name in names:
            monkeypatch.setitem(ckan_config, name, '')
        yield
        for name in names:
            delete_system_info(name)

    def stored_files(self):
        return self.folder.listdir() if self.folder.check() else []

    def upload(self, app, **files):
        """ Saves the form with files: bar=(content, name, type the browser sends). """
        data = {'save': '', 'color_1': '#123456'}
        for kind, (content, name, mimetype) in files.items():
            data['%s_chart' % kind] = ''
            data['%s_chart_upload' % kind] = (BytesIO(content), name, mimetype)
        return app.post(url_for('admin_visualize.visualize_data'), headers=sysadmin_headers(),
                        data=data, content_type='multipart/form-data', follow_redirects=False)

    @pytest.mark.parametrize('content, name, mimetype', [
        (PNG, 'icon.png', 'image/png'),
        (JPEG, 'icon.jpg', 'image/jpeg'),
        (JPEG, 'icon.jpeg', 'image/jpeg'),
    ], ids=['png', 'jpg', 'jpeg'])
    def test_png_and_jpeg_are_stored(self, app, content, name, mimetype):
        response = self.upload(app, bar=(content, name, mimetype))

        assert response.status_code == 302
        stored, = self.stored_files()
        assert stored.read_binary() == content
        assert get_system_info('bar_chart_icon') == stored.basename
        assert get_system_info('line_chart_icon') == '/base/images/Line-symbol.png'

    @pytest.mark.parametrize('content, name, mimetype', [
        (SVG, 'icon.svg', 'image/svg+xml'),
        (SVG, 'renamed.png', 'image/png'),
        (GIF, 'renamed.png', 'image/png'),
        (b'<html><script>alert(1)</script></html>', 'renamed.png', 'image/png'),
        (b'Just some text', 'renamed.jpg', 'image/jpeg'),
        (b'', 'empty.png', 'image/png'),
        (PNG, 'icon.svg', 'image/svg+xml'),
    ], ids=['svg', 'svg-as-png', 'gif-as-png', 'html-as-png', 'text-as-jpg', 'empty', 'png-as-svg'])
    def test_other_files_give_a_form_error(self, app, content, name, mimetype):
        response = self.upload(app, line=(content, name, mimetype))

        assert response.status_code == 200
        assert 'Line Chart Icon: ' in response.body
        assert 'Successfully updated' not in response.body
        # The colours that were filled in are still in the form
        assert 'value="#123456"' in response.body
        assert self.stored_files() == []
        assert get_system_info('visualize_colors') is None
        assert get_system_info('line_chart_icon') is None

    def test_a_too_large_file_gives_a_form_error(self, app, monkeypatch, ckan_config):
        monkeypatch.setitem(ckan_config, 'ckan.max_image_size', 1)
        response = self.upload(app, bar=(PNG + b'0' * 1024 * 1024, 'large.png', 'image/png'))

        assert response.status_code == 200
        assert 'Bar Chart Icon: File upload too large' in response.body
        assert self.stored_files() == []

    def test_no_storage_path_gives_a_form_error(self, app, monkeypatch, ckan_config):
        monkeypatch.setitem(ckan_config, 'ckan.storage_path', None)
        response = self.upload(app, bar=(PNG, 'icon.png', 'image/png'))

        assert response.status_code == 200
        assert 'Bar Chart Icon: File uploads are not enabled' in response.body

    def test_a_new_icon_replaces_the_previous_file(self, app):
        self.upload(app, bar=(PNG, 'first.png', 'image/png'))
        self.upload(app, bar=(JPEG, 'second.jpg', 'image/jpeg'))

        stored, = self.stored_files()
        assert stored.read_binary() == JPEG
        assert get_system_info('bar_chart_icon') == stored.basename

    @pytest.mark.parametrize('bad', [
        (SVG, 'renamed.png', 'image/png'),
        (PNG + b'0' * 1024 * 1024, 'large.png', 'image/png'),
    ], ids=['svg-as-png', 'too-large'])
    def test_one_bad_file_leaves_the_other_icons_alone(self, app, monkeypatch, ckan_config, bad):
        monkeypatch.setitem(ckan_config, 'ckan.max_image_size', 1)
        self.upload(app, bar=(PNG, 'first.png', 'image/png'))
        response = self.upload(app, bar=(JPEG, 'second.jpg', 'image/jpeg'), point=bad)

        assert response.status_code == 200
        stored, = self.stored_files()
        assert stored.read_binary() == PNG
        assert get_system_info('bar_chart_icon') == stored.basename
