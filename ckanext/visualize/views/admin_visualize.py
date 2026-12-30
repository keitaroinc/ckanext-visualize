# encoding: utf-8

"""
Copyright (c) 2019 Keitaro AB

Use of this source code is governed by an MIT license
that can be found in the LICENSE file or at
https://opensource.org/licenses/MIT.
"""

import json
import os
from natsort import natsorted

from werkzeug.datastructures import FileStorage as FlaskFileStorage

from flask import Blueprint

from ckan.common import config
import ckan.lib.uploader as uploader
import ckan.model as model
import ckan.logic as logic
from ckan.plugins.toolkit import (
    NotAuthorized,
    get_action, _, request,
    abort, render, h, g, redirect_to
)
import ckan.lib.navl.dictization_functions as dict_fns

from ckanext.visualize.default_color_palette import DEFAULT_COLORS

tuplize_dict = logic.tuplize_dict
clean_dict = logic.clean_dict
parse_params = logic.parse_params

CHART_TYPES = ('bar', 'line', 'point')

admin_visualize = Blueprint(u'admin_visualize', __name__, url_prefix=u'/ckan-admin')


@admin_visualize.before_request
def before_request():
    try:
        context = dict(model=model, user=g.user, auth_user_obj=g.userobj)
        logic.check_access(u'sysadmin', context)
    except NotAuthorized:
        abort(403, _(u'Need to be system administrator to administer'))


def visualize_data():
    data_dict = clean_dict(
        dict_fns.unflatten(tuplize_dict(parse_params(request.form))))
    data_dict.update(clean_dict(
        dict_fns.unflatten(tuplize_dict(parse_params(request.files)))
    ))
    if request.method == 'POST' and 'save' in data_dict:
        del data_dict['save']
        colors = []

        for key in natsorted(data_dict.keys()):
            if key.startswith('color_'):
                color = {}
                color[key] = data_dict.get(key)
                colors.append(color)

        icons, errors = _save_chart_icons(data_dict)
        if errors:
            return _render_page(colors, errors)

        data_dict = dict(icons, visualize_colors=json.dumps(colors))
        get_action('config_option_update')({}, data_dict)
        h.flash_success(_('Successfully updated.'))
        return redirect_to('admin_visualize.visualize_data')
    elif request.method == 'POST' and request.args.get('reset') == 'true':
        visualize_colors = []
        for i, default_color in enumerate(DEFAULT_COLORS):
            color = {}
            key_name = 'color_{0}'.format(i + 1)
            color[key_name] = default_color
            visualize_colors.append(color)

        data_dict = {
            'visualize_colors': json.dumps(visualize_colors),
            'bar_chart_icon': '/base/images/Bar-symbol.png',
            'line_chart_icon': '/base/images/Line-symbol.png',
            'point_chart_icon': '/base/images/Point-symbol.png',
        }
        get_action('config_option_update')({}, data_dict)
        h.flash_success(_('Successfully updated.'))
        return redirect_to('admin_visualize.visualize_data')

    # Initially set the colors from the default color palette.
    if not config.get('visualize_colors'):
        visualize_colors = []
        for i, default_color in enumerate(DEFAULT_COLORS):
            color = {}
            key_name = 'color_{0}'.format(i + 1)
            color[key_name] = default_color
            visualize_colors.append(color)
    else:
        visualize_colors = json.loads(config.get('visualize_colors'))

    return _render_page(visualize_colors)


def _render_page(visualize_colors, error_summary=None):
    data = {'visualize_colors': visualize_colors}
    for chart_type in CHART_TYPES:
        name = '{0}_chart_icon'.format(chart_type)
        data[name] = config.get(name)

    return render('admin/visualize_data.html', extra_vars={
        'data': data,
        'error_summary': error_summary or {},
    })


def _save_chart_icons(data):
    """ Stores the uploaded icons.

    All files are checked before the first one is stored, because storing a new
    icon also deletes the previous one.

    :returns: The settings of the three icons, and the errors per icon
    :rtype: tuple """

    uploads = {}
    errors = {}

    for step in (_check_chart_icon, _store_chart_icon):
        for chart_type in CHART_TYPES:
            try:
                step(chart_type, data, uploads)
            except logic.ValidationError as error:
                label = '{0} Chart Icon'.format(chart_type.capitalize())
                errors[label] = ' '.join(sum(error.error_dict.values(), []))
        if errors:
            return {}, errors

    icons = {}
    for chart_type in CHART_TYPES:
        name = '{0}_chart_icon'.format(chart_type)
        icons[name] = (data.get('{0}_chart'.format(chart_type)) or config.get(name) or
                       '/base/images/{0}-symbol.png'.format(chart_type.capitalize()))
    return icons, {}


def _check_chart_icon(chart_type, data, uploads):
    field = '{0}_chart'.format(chart_type)
    image = data.get(field + '_upload')

    # Browsers always send the file field, without a filename if no file was chosen
    if not isinstance(image, FlaskFileStorage) or not image.filename:
        return

    # The previous icon is deleted when the new one is stored, if it was uploaded too
    previous = config.get(field + '_icon') or ''
    if previous.startswith(('http', '/')):
        previous = ''

    # CKAN checks the name, the declared type and the content of the file here
    upload = uploader.get_uploader('chart_icons', previous)
    upload.update_data_dict(data, field, field + '_upload', field + '_clear_upload')
    if not upload.filename:
        raise logic.ValidationError({field: [_('File uploads are not enabled')]})

    image.stream.seek(0, os.SEEK_END)
    size = image.stream.tell()
    image.stream.seek(0)
    if size > uploader.get_max_image_size() * uploader.MB:
        raise logic.ValidationError({field: [_('File upload too large')]})

    uploads[chart_type] = upload


def _store_chart_icon(chart_type, data, uploads):
    if chart_type in uploads:
        uploads[chart_type].upload(uploader.get_max_image_size())


admin_visualize.add_url_rule(u'/visualize_data',
                             view_func=visualize_data,
                             methods=[u'GET', u'POST'])
