""" The icons and CSS classes that the extension uses must exist in CKAN's themes. """

import os
import re

import ckan
import pytest
from bs4 import BeautifulSoup

import ckanext.visualize
from ckan.plugins import toolkit
from ckan.tests import factories, helpers

CKAN = os.path.dirname(ckan.__file__)
EXTENSION = os.path.dirname(ckanext.visualize.__file__)
# Midnight Blue is new in CKAN 2.12
THEMES = [theme for theme in ('public', 'public-midnight-blue')
          if os.path.isdir(os.path.join(CKAN, theme))]


def theme_css(theme, path):
    with open(os.path.join(CKAN, theme, 'base', path)) as f:
        return f.read()


def used_icons():
    """ All icon names in the Python, HTML and JavaScript files. """
    icons = set()
    for folder, _, names in os.walk(EXTENSION):
        if 'vendor' in folder or 'tests' in folder:
            continue
        for name in names:
            if name.endswith(('.py', '.html', '.js')):
                with open(os.path.join(folder, name)) as f:
                    text = f.read()
                icons.update(re.findall(r'\bfa-([a-z0-9-]+)', text))
                icons.update(re.findall(r"\bicon'?[=:] ?'([a-z0-9-]+)'", text))
    return icons


@pytest.mark.parametrize('theme', THEMES)
def test_icons_exist(theme):
    css = theme_css(theme, 'vendor/fontawesome-free/css/all.css')
    icons = used_icons()

    # One from each way to name an icon, so that the search itself is tested
    assert {'calculator', 'arrow-left'} <= icons
    assert [icon for icon in sorted(icons)
            if not re.search(r'\.fa-%s(?![a-z0-9-])' % icon, css)] == []


@pytest.mark.parametrize('theme', THEMES)
def test_class_that_hides_elements_exists(theme):
    assert re.search(r'\.d-none\s*\{\s*display:\s*none', theme_css(theme, 'css/main.css'))


@pytest.mark.usefixtures('with_plugins', 'clean_db')
class TestViewerPage(object):

    @pytest.fixture
    def page(self, app):
        dataset = factories.Dataset()
        resource = factories.Resource(package_id=dataset['id'])
        helpers.call_action('datastore_create', resource_id=resource['id'], force=True,
                            fields=[{'id': 'Age', 'type': 'numeric'}], records=[{'Age': 35}])
        url = toolkit.url_for('visualize.visualize_data', resource_id=resource['id'])
        return BeautifulSoup(app.get(url).body, 'html.parser')

    def test_chart_and_message_start_hidden(self, page):
        assert 'd-none' in page.select_one('.chart-container')['class']
        assert 'd-none' in page.select_one('.chart-unsupported')['class']
        assert 'd-none' not in page.select_one('.no-chart-container')['class']

    def test_all_stylesheets_exist(self, app, page):
        # The test settings of CKAN 2.10 add a made-up link, without a slash
        links = [link['href'] for link in page.find_all('link', rel='stylesheet')
                 if link['href'].startswith('/')]

        assert links
        assert [link for link in links if app.get(link).status_code != 200] == []

    def test_no_classes_of_bootstrap_3(self, page):
        """ CKAN 2.10 and later have Bootstrap 5, where these have no style. """
        old = {'panel', 'panel-default', 'panel-heading', 'panel-body', 'panel-footer',
               'img-responsive', 'hidden', 'btn-default', 'pull-left', 'pull-right'}
        wrapper = page.select_one('.visualize-wrapper')
        used = {name for tag in wrapper.find_all(class_=True) for name in tag['class']}

        assert 'card' in used
        assert sorted(used & old) == []
