""" The icons and CSS classes that the extension uses must exist in CKAN's themes. """

import os
import re

import ckan
import pytest
from bs4 import BeautifulSoup

import ckanext.visualize
from ckan.lib.extract import extract_ckan
from ckan.plugins import toolkit
from ckan.tests import factories, helpers
from ckanext.visualize.tests.test_blueprints import sysadmin_headers

CKAN = os.path.dirname(ckan.__file__)
EXTENSION = os.path.dirname(ckanext.visualize.__file__)
# Midnight Blue is new in CKAN 2.12
THEMES = [theme for theme in ('public', 'public-midnight-blue')
          if os.path.isdir(os.path.join(CKAN, theme))]


# CKAN 2.10 and later have Bootstrap 5, where these have no style
BOOTSTRAP_3 = {'panel', 'panel-default', 'panel-heading', 'panel-body', 'panel-footer',
               'img-responsive', 'center-block', 'hidden', 'btn-default', 'control-label',
               'pull-left', 'pull-right'}


def assert_bootstrap_5(part):
    used = {name for tag in part.find_all(class_=True) for name in tag['class']}

    assert 'card-body' in used
    assert sorted(used & BOOTSTRAP_3) == []


def resource_with_data():
    dataset = factories.Dataset()
    resource = factories.Resource(package_id=dataset['id'])
    helpers.call_action('datastore_create', resource_id=resource['id'], force=True,
                        fields=[{'id': 'Age', 'type': 'numeric'}], records=[{'Age': 35}])
    return resource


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
    assert {'calculator', 'chart-bar'} <= icons
    assert [icon for icon in sorted(icons)
            if not re.search(r'\.fa-%s(?![a-z0-9-])' % icon, css)] == []


@pytest.mark.parametrize('theme', THEMES)
def test_class_that_hides_elements_exists(theme):
    assert re.search(r'\.d-none\s*\{\s*display:\s*none', theme_css(theme, 'css/main.css'))


@pytest.mark.usefixtures('with_plugins', 'clean_db')
class TestViewerPage(object):

    @pytest.fixture
    def page(self, app):
        resource = resource_with_data()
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
        assert_bootstrap_5(page.select_one('.visualize-wrapper'))


@pytest.mark.usefixtures('with_plugins', 'clean_db')
class TestAdminPage(object):

    @pytest.fixture
    def form(self, app):
        url = toolkit.url_for('admin_visualize.visualize_data')
        response = app.get(url, headers=sysadmin_headers())
        return BeautifulSoup(response.body, 'html.parser').find(
            'form', enctype='multipart/form-data')

    @pytest.fixture
    def sidebar(self, app):
        url = toolkit.url_for('admin_visualize.visualize_data')
        response = app.get(url, headers=sysadmin_headers())
        return BeautifulSoup(response.body, 'html.parser').select_one('.module-narrow')

    def test_no_classes_of_bootstrap_3(self, form):
        assert_bootstrap_5(form)

    def test_sidebar_explains_the_options(self, sidebar):
        names = [name.text for name in sidebar.select('.module-content p strong')]

        assert names == ['Chart Colors:', 'Chart Icons:', 'Reset:']

    def test_sidebar_can_be_translated(self, sidebar):
        path = os.path.join(EXTENSION, 'templates', 'admin', 'visualize_data.html')
        with open(path, 'rb') as f:
            messages = [message for _, _, message, _ in extract_ckan(f, ['_'], [], options={})]
        texts = [text.rstrip(':') for text in sidebar.stripped_strings]

        assert texts
        assert [text for text in texts if text not in messages] == []

    @pytest.mark.parametrize('script', ['add', 'remove', 'reset'])
    def test_scripts_use_the_label_class_of_the_page(self, form, script):
        """ The scripts add colors, and number the labels again when one is removed. """
        path = 'assets/js/modules/visualize-colors-settings-%s.js' % script
        with open(os.path.join(EXTENSION, path)) as f:
            names = re.findall(r"[a-z]+-label", f.read())
        labels = form.select('.color-input label')

        assert names and labels
        assert all(label['class'] == names for label in labels)


@pytest.mark.usefixtures('with_plugins', 'clean_db')
class TestAddViewPage(object):

    @pytest.fixture
    def add_page(self, app):
        def get(view_type):
            resource = resource_with_data()
            url = '/dataset/%s/resource/%s/new_view?view_type=%s' % (
                resource['package_id'], resource['id'], view_type)
            return BeautifulSoup(app.get(url, headers=sysadmin_headers()).body, 'html.parser')
        return get

    def test_preview_is_always_shown_for_a_chart(self, add_page):
        page = add_page('visualize')

        assert len(page.select('.view-preview-container .visualize-wrapper')) == 1

    def test_no_preview_for_other_views(self, add_page):
        page = add_page('text_view')

        assert page.select_one('button[name=save]')
        assert page.select('.view-preview-container') == []

    def test_buttons_are_those_of_ckan(self, add_page):
        """ Our template must not be a copy, since CKAN's own one changes. """
        with open(os.path.join(CKAN, 'templates', 'package', 'view_edit_base.html')) as f:
            expected = re.search(r'class="(btn [\w-]+)"', f.read()).group(1)
        button = add_page('visualize').select_one('a.btn .fa-eye').find_parent('a')

        assert ' '.join(button['class']) == expected
